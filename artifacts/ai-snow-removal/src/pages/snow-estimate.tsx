import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { createQuoteRequest } from '@workspace/api-client-react';
import { ArrowLeft, CheckCircle2, LoaderCircle, Send, X } from 'lucide-react';
import { PAGES, SITE } from '@/site';
import { SiteLayout } from '@/components/site-layout';
import { QUOTE_SUBMITTED_KEY } from '@/components/quote-section';
import { SnowDrift } from '@/components/page-sections';
import { QuizTrust } from '@/components/quiz-trust';
import { trackQuizDisqualified } from '@/lib/tracking';

// Qualifying quiz for paid traffic. Only people who pass every question reach the contact step,
// and only those submissions fire the Meta "Lead" event (see thank-you page). Anyone who does not
// qualify is offered the regular quote form, which does not fire the Meta Lead event.

type Option = { label: string; dq?: boolean; areas?: ('driveway' | 'sidewalk' | 'staircase')[] };
type Step = { key: string; question: string; options: Option[]; dqMessage?: string };

const STEPS: Step[] = [
  {
    key: 'Area',
    question: 'Where is the home that needs snow removal?',
    options: [
      { label: 'Grande Prairie' },
      { label: 'Clairmont or Sexsmith' },
      { label: 'County of Grande Prairie (rural)' },
      { label: 'Somewhere else', dq: true },
    ],
    dqMessage: 'We only clear driveways in Grande Prairie, Clairmont, Sexsmith and the County right now.',
  },
  {
    key: 'Driveway size',
    question: 'How big is the driveway?',
    options: [{ label: '1-car' }, { label: '2-car' }, { label: '3-car or bigger' }, { label: 'Long rural driveway' }],
  },
  {
    key: 'Areas to clear',
    question: 'What else needs clearing?',
    options: [
      { label: 'Just the driveway', areas: ['driveway'] },
      { label: 'Driveway + walkway', areas: ['driveway', 'sidewalk'] },
      { label: 'Driveway + walkway + steps', areas: ['driveway', 'sidewalk', 'staircase'] },
    ],
  },
  {
    key: 'Budget',
    question: `Seasonal plans start at $${SITE.priceFrom}/month. Does that work for you?`,
    options: [
      { label: 'Yes, that works' },
      { label: 'Yes, if it covers walkways and steps too' },
      { label: "No, that's more than I want to spend", dq: true },
    ],
    dqMessage: "It sounds like our seasonal plan isn't the right fit for you this winter.",
  },
  {
    key: 'Start',
    question: 'When do you want service to start?',
    options: [{ label: 'Right away' }, { label: 'Before the next snowfall' }, { label: 'Just looking for next winter', dq: true }],
    dqMessage: 'Our routes are booked for this winter. Leave your details and we can reach out before next season.',
  },
];

const MIN_FILL_MS = 3000;
// Progress is saved in the browser so someone who taps away and comes back picks up where they stopped.
const PROGRESS_KEY = 'ai-snow-quiz-progress';
const PROGRESS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function onlyDigits(value: string) {
  let d = value.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  return d.slice(0, 10);
}
function formatPhone(d: string) {
  if (d.length > 6) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length > 3) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return d;
}
// Real 10-digit North American number: area code and exchange can't start with 0 or 1, no fake patterns.
function isRealPhone(d: string) {
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) && !/^(\d)\1{9}$/.test(d) && d !== '2345678901';
}

export default function SnowEstimatePage() {
  const [, setLocation] = useLocation();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [dq, setDq] = useState<Step | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [website, setWebsite] = useState('');
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const contactShownAt = useRef(0);
  const requestIdRef = useRef<string | null>(null);
  const restored = useRef(false);
  const quizRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PROGRESS_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { step?: number; answers?: number[]; name?: string; address?: string; at?: number };
        const valid =
          typeof saved.step === 'number' && saved.step > 0 && saved.step <= STEPS.length &&
          Array.isArray(saved.answers) && saved.answers.length >= saved.step &&
          saved.answers.slice(0, saved.step).every((a, i) => Number.isInteger(a) && STEPS[i].options[a] && !STEPS[i].options[a].dq) &&
          Date.now() - (saved.at ?? 0) < PROGRESS_TTL_MS;
        if (valid) {
          setAnswers(saved.answers!.slice(0, saved.step));
          setStep(saved.step!);
          setName(saved.name ?? '');
          setAddress(saved.address ?? '');
          if (saved.step === STEPS.length) contactShownAt.current = Date.now();
        }
      }
    } catch {
      // Storage blocked: start fresh.
    }
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    try {
      if (step === 0 && answers.length === 0) window.localStorage.removeItem(PROGRESS_KEY);
      else window.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ step, answers, name, address, at: Date.now() }));
    } catch {
      // Storage blocked: progress just isn't saved.
    }
  }, [step, answers, name, address]);

  const total = STEPS.length + 1;
  const onContact = step === STEPS.length;
  const digits = onlyDigits(phone);
  const phoneOk = isRealPhone(digits);
  const formOk = name.trim().length >= 2 && address.trim().length >= 3 && phoneOk;

  const choose = (index: number) => {
    const current = STEPS[step];
    setPicked(index);
    window.setTimeout(() => {
      setPicked(null);
      if (current.options[index].dq) {
        trackQuizDisqualified(current.key);
        try {
          window.localStorage.removeItem(PROGRESS_KEY);
        } catch {
          // ignore
        }
        restored.current = false;
        setDq(current);
        return;
      }
      const next = [...answers];
      next[step] = index;
      setAnswers(next);
      if (step + 1 === STEPS.length) contactShownAt.current = Date.now();
      setStep(step + 1);
    }, 200);
  };

  const restart = () => {
    restored.current = true;
    try {
      window.localStorage.removeItem(PROGRESS_KEY);
    } catch {
      // ignore
    }
    setDq(null);
    setStep(0);
    setAnswers([]);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (!formOk || sending) return;
    const isBot = website !== '' || Date.now() - contactShownAt.current < MIN_FILL_MS;
    const requestId = requestIdRef.current ?? crypto.randomUUID();
    requestIdRef.current = requestId;
    setSending(true);
    setError('');
    try {
      if (!isBot) {
        const areas = STEPS[2].options[answers[2]].areas ?? ['driveway'];
        const quizAnswers = STEPS.map((s, i) => `${s.key}: ${s.options[answers[i]].label}`).join('\n');
        await createQuoteRequest({
          requestId,
          name: name.trim(),
          phone: formatPhone(digits),
          email: '',
          address: address.trim(),
          propertyAreas: [...areas],
          website,
          quizAnswers,
        });
        try {
          window.sessionStorage.setItem(QUOTE_SUBMITTED_KEY, JSON.stringify({ requestId, service: 'snow', source: 'quiz' }));
        } catch {
          // Storage blocked: the thank-you page still shows.
        }
      }
      try {
        window.localStorage.removeItem(PROGRESS_KEY);
      } catch {
        // ignore
      }
      setLocation('/thank-you?service=snow');
      window.scrollTo({ top: 0 });
    } catch (err) {
      const status = typeof err === 'object' && err !== null && 'status' in err ? err.status : null;
      setError(
        status === 429
          ? `We received several requests from this connection. Please wait a few minutes, or call us at ${SITE.phoneDisplay}.`
          : `We could not send your request right now. Please try again, or call us at ${SITE.phoneDisplay}.`,
      );
      setSending(false);
    }
  };

  const optionClass = (active: boolean) =>
    `flex w-full items-center gap-3 rounded-xl border px-4 py-4 text-left text-base font-semibold transition-colors ${active ? 'border-ice bg-ice/10 text-white' : 'border-white/10 bg-base-2 text-slate-100 hover:border-ice/60'}`;
  const inputClass = (bad: boolean) =>
    `w-full rounded-xl border bg-base-2 px-4 py-3.5 text-base text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 ${bad ? 'border-red-400 focus:ring-red-500/30' : 'border-white/10 focus:border-ice focus:ring-ice/40'}`;
  const labelClass = 'text-xs font-bold uppercase tracking-[0.14em] text-slate-300';

  let body;
  if (dq) {
    body = (
      <div className="text-center" data-testid="quiz-disqualified">
        <X size={44} className="mx-auto text-slate-400" aria-hidden="true" />
        <h2 className="heading-xl mt-4 text-3xl text-white">Thanks for checking</h2>
        <p className="mt-3 text-slate-300">{dq.dqMessage}</p>
        <p className="mt-2 text-slate-300">You can still request a free estimate and we'll take a look.</p>
        <a href="/snow-removal-quote" className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-full bg-ice px-8 py-4 text-base font-extrabold uppercase tracking-[0.08em] text-ink hover:bg-ice-soft">
          Request a free estimate
        </a>
        <button type="button" onClick={restart} className="mt-4 text-sm font-semibold text-slate-400 hover:text-white">Start over</button>
      </div>
    );
  } else if (onContact) {
    body = (
      <form onSubmit={submit} noValidate aria-busy={sending} data-testid="quiz-contact">
        <p className="text-lg font-bold text-white">Last step: where should we send your free estimate?</p>
        <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
          <label htmlFor="quiz-website">Website</label>
          <input id="quiz-website" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" />
        </div>
        <div className="mt-5 space-y-4">
          <div className="space-y-2">
            <label htmlFor="quiz-name" className={labelClass}>Full name</label>
            <input id="quiz-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" className={inputClass(touched && name.trim().length < 2)} />
          </div>
          <div className="space-y-2">
            <label htmlFor="quiz-phone" className={labelClass}>Phone number</label>
            <input id="quiz-phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="(780) 555-1234" value={formatPhone(digits)} onChange={(e) => setPhone(e.target.value)} className={inputClass((touched || digits.length === 10) && !phoneOk)} aria-describedby="quiz-phone-error" />
            {digits.length > 0 && !phoneOk && (
              <p id="quiz-phone-error" className="text-sm text-red-400">{digits.length < 10 ? 'Enter all 10 digits.' : 'Enter a real 10-digit phone number.'}</p>
            )}
          </div>
          <div className="space-y-2">
            <label htmlFor="quiz-address" className={labelClass}>Address for snow removal</label>
            <input id="quiz-address" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" placeholder="Street address" className={inputClass(touched && address.trim().length < 3)} />
          </div>
        </div>
        <button type="submit" disabled={!formOk || sending} className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-full bg-ice px-8 py-4 text-base font-extrabold uppercase tracking-[0.08em] text-ink transition-colors hover:bg-ice-soft disabled:cursor-not-allowed disabled:opacity-50" data-testid="button-quiz-submit">
          {sending ? <>Sending… <LoaderCircle size={18} className="animate-spin" /></> : <>Get my free estimate <Send size={18} /></>}
        </button>
        <p className="mt-3 text-center text-sm text-slate-400">Free estimate. Nothing is booked until you sign.</p>
        {error && <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300" role="alert">{error}</p>}
      </form>
    );
  } else {
    const current = STEPS[step];
    body = (
      <div data-testid={`quiz-step-${step + 1}`}>
        <p className="text-lg font-bold text-white">{current.question}</p>
        <div className="mt-5 space-y-2.5">
          {current.options.map((option, i) => (
            <button key={option.label} type="button" onClick={() => choose(i)} disabled={picked !== null} className={optionClass(picked === i || answers[step] === i)}>
              <span className={`h-4 w-4 shrink-0 rounded-full border-2 ${picked === i ? 'border-ice bg-ice' : 'border-slate-500'}`} aria-hidden="true" />
              {option.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <SiteLayout page={PAGES['/snow-estimate']} cta={false} mobileBar={false}>
      <section className="hero-fallback relative overflow-hidden text-white" aria-labelledby="page-title">
        <div className="snowfall" aria-hidden="true" />
        <div className="relative mx-auto max-w-xl px-4 pb-24 pt-32 sm:px-6 md:pt-36">
          <p className="eyebrow text-center text-ice">Grande Prairie homeowners</p>
          <h1 id="page-title" className="heading-xl mt-3 text-center text-4xl md:text-5xl">See what snow removal costs for your driveway</h1>
          <p className="mt-3 text-center text-slate-300">5 quick taps. No email needed.</p>
          <div ref={quizRef} className="mt-8 scroll-mt-28 rounded-3xl border border-white/10 bg-raise p-6 shadow-[0_30px_80px_-30px_rgba(5,8,12,0.45)] sm:p-8">
            {!dq && (
              <div className="mb-6">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-[0.14em] text-slate-400">
                  <span>Step {Math.min(step + 1, total)} of {total}</span>
                  {step > 0 && (
                    <button type="button" onClick={() => setStep(step - 1)} className="inline-flex items-center gap-1 text-slate-400 hover:text-white">
                      <ArrowLeft size={14} aria-hidden="true" /> Back
                    </button>
                  )}
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-ice transition-all" style={{ width: `${(step / total) * 100}%` }} />
                </div>
              </div>
            )}
            {body}
          </div>
          <p className="mt-6 flex items-center justify-center gap-2 text-sm text-slate-300">
            <CheckCircle2 size={16} className="text-ice" aria-hidden="true" /> Plans from ${SITE.priceFrom}/month · Fully insured
          </p>
        </div>
        <SnowDrift />
      </section>
      <QuizTrust onStart={() => quizRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
    </SiteLayout>
  );
}
