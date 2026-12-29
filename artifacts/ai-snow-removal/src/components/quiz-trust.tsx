import { ArrowUp, FileText, ShieldCheck, Snowflake, Star } from 'lucide-react';
import { SITE } from '@/site';

const GOOGLE_REVIEWS_URL =
  'https://www.google.com/maps/search/?api=1&query=Ai%20Landscaping%20%26%20SnowRemoval%20Grande%20Prairie&query_place_id=ChIJa3mgXgCXkFMRodPu1w57Hec';

// Real reviews only: word-for-word lines from public Google and Facebook reviews of the business.
// Do not edit the wording. Add new ones the same way (exact line, reviewer name, where it was posted).
const REVIEWS: { quote: string; name: string; source: string }[] = [
  {
    quote: 'Professional, reliable, and always going above and beyond.',
    name: 'Alex Reimer',
    source: 'Facebook review, snow removal',
  },
  {
    quote: 'I would without a doubt hire them again!!',
    name: 'Martin Gallant',
    source: 'Google review',
  },
  {
    quote: "He's very friendly and professional and I would highly recommend him.",
    name: 'Joanne Tally',
    source: 'Google review, landscaping',
  },
  {
    quote: 'Love these guys, very professional, doing an excellent job.',
    name: 'Abe Reimer',
    source: 'Google review',
  },
];

const FACTS = [
  { icon: ShieldCheck, text: 'Fully insured in Alberta' },
  { icon: Snowflake, text: `We come out at about ${SITE.triggerCm} cm of snow` },
  { icon: FileText, text: 'You read the agreement before anything is booked' },
];

function Stars() {
  return (
    <span className="flex gap-0.5 text-amber-400" role="img" aria-label="5 out of 5 stars">
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" />
      ))}
    </span>
  );
}

// Sits under the /snow-estimate quiz for people who scroll down before they answer.
export function QuizTrust({ onStart }: { onStart: () => void }) {
  return (
    <section className="bg-base px-4 pb-20 pt-12 text-white sm:px-6" aria-labelledby="reviews-title" data-testid="quiz-trust">
      <div className="mx-auto max-w-xl">
        <h2 id="reviews-title" className="heading-xl text-center text-3xl md:text-4xl">What Neil's customers say</h2>
        <a
          href={GOOGLE_REVIEWS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex items-center justify-center gap-2 text-sm font-semibold text-slate-200 hover:text-white"
          data-testid="link-google-reviews"
        >
          <Stars /> <span className="underline underline-offset-4">5.0 on Google</span>
        </a>
        <ul className="mt-8 space-y-3">
          {REVIEWS.map((review) => (
            <li key={review.name} className="rounded-2xl border border-white/10 bg-raise p-5">
              <Stars />
              <blockquote className="mt-3 text-lg font-semibold leading-snug">&ldquo;{review.quote}&rdquo;</blockquote>
              <p className="mt-3 text-sm text-slate-300">
                <span className="font-bold text-white">{review.name}</span> · {review.source}
              </p>
            </li>
          ))}
        </ul>

        <div className="mt-10 overflow-hidden rounded-3xl border border-white/10 bg-raise">
          <img
            src="/images/neil-tractors.webp"
            alt="Neil from Ai Landscaping & Snow Removal between two of his tractors in Grande Prairie"
            width={1080}
            height={1080}
            loading="lazy"
            decoding="async"
            className="w-full"
          />
          <div className="p-6">
            <p className="text-xl font-bold">You'll be dealing with Neil</p>
            <ul className="mt-4 space-y-3 text-slate-200">
              {FACTS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3">
                  <Icon size={20} className="shrink-0 text-ice" aria-hidden="true" /> {text}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <button
          type="button"
          onClick={onStart}
          className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full bg-ice px-8 py-4 text-base font-extrabold uppercase tracking-[0.08em] text-ink hover:bg-ice-soft"
          data-testid="button-back-to-quiz"
        >
          Get my free estimate <ArrowUp size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
