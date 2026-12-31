'use client';

import { Check } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { cn } from '@/lib/cn';
import { Play } from './play';
import { ApplyScene, ChooseScene, InterviewScene, OfferScene, PublishScene, RequestScene } from './scenes';
import { PRODUCT } from '@/lib/company';

const STEPS: { title: string; text: string; points: string[]; scene: ComponentType; fold: string }[] = [
  { title: 'Ask for the position', text: `A manager says who is needed and why. ${PRODUCT} reserves the budget, works out who has to approve, and reminds them before time runs out.`, points: ['Rules by salary, grade, headcount, department or cost center', 'Late approvals are passed on instead of forgotten', 'A rejected request can be changed and submitted again'], scene: RequestScene, fold: 'bg-mint' },
  { title: 'Publish the job', text: 'The approved position becomes a job on your careers page. Each place you share it gets its own link, so you see where people come from.', points: ['Start from a drafted description instead of a blank page', 'Save it as a draft and publish when you are ready', 'Choose the job boards it should go to'], scene: PublishScene, fold: 'bg-green' },
  { title: 'Receive applications', text: 'People apply without an account. Their resume fills in the form, and you decide which questions it asks.', points: ['Reads PDF, Word and text files', 'Required questions, choices, dates and more, per job', 'The same person applying again does not become a second record'], scene: ApplyScene, fold: 'bg-forest' },
  { title: 'Compare and choose', text: 'Every applicant is compared with what the job asks for. The score helps you decide where to start; moving or rejecting someone is always up to your team.', points: ['See what speaks for someone and what is missing', 'Notes and the full history sit next to the application', 'Candidates get an email when something changes'], scene: ChooseScene, fold: 'bg-mint' },
  { title: 'Meet them', text: 'Schedule interviews with a Google Meet or Zoom link, or your own. Interviewers write their feedback next to the application, not in a chat somewhere.', points: ['Phone, video, in person, technical and final rounds', 'Move or cancel an interview and the candidate gets an email', 'A rating, strengths, concerns and a clear yes or no'], scene: InterviewScene, fold: 'bg-forest' },
  { title: 'Send the offer', text: 'The offer is answered online. Once it is accepted, the position is filled, the budget is booked and the job closes itself.', points: ['Pay, start date, benefits and a deadline in one place', 'Answered with one click, and you hear about it at once', 'Several openings on one request are counted one by one'], scene: OfferScene, fold: 'bg-green' },
];

/** One hire from start to end. On wide screens the scene stays in place while the text moves past it. */
export function Story() {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const watcher = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.step))),
      { rootMargin: '-50% 0px -50% 0px' }, // the step that crosses the middle of the screen
    );
    list.current!.querySelectorAll('[data-step]').forEach((step) => watcher.observe(step));
    return () => watcher.disconnect();
  }, []);

  const Scene = STEPS[active].scene;
  return (
    <div className="grid gap-x-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <ol ref={list} className="max-lg:grid max-lg:gap-20">
        {STEPS.map((step, i) => (
          <li key={step.title} data-step={i} className="flex flex-col justify-center lg:min-h-[74vh]">
            <span aria-hidden className={cn('mb-5 h-3 w-24 [--fold:9px]', i === 5 ? 'fold-arrow [--tip:9px]' : i % 2 ? 'fold-up' : 'fold-down', step.fold)} />
            <h3 className={cn('text-2xl font-extrabold tracking-[-0.015em] transition-colors duration-300', i !== active && 'lg:text-stone')}>{step.title}</h3>
            <p className="mt-3 max-w-md text-lg text-slate">{step.text}</p>
            <ul className="mt-5 grid max-w-md gap-2.5 text-base">
              {step.points.map((point) => <li key={point} className="flex gap-3"><Check className="mt-1 size-4 shrink-0 text-forest" strokeWidth={3} aria-hidden />{point}</li>)}
            </ul>
            <div aria-hidden className="mt-8 lg:hidden"><Play><step.scene /></Play></div>
          </li>
        ))}
      </ol>
      <div aria-hidden className="max-lg:hidden">
        <div className="sticky top-[calc(50vh-17.5rem)] my-[calc(37vh-19rem)] flex h-[38rem] flex-col">
          <div className="flex [--fold:14px]">
            {STEPS.map((step, i) => (
              <span key={step.title} className={cn('relative h-7 flex-1 bg-line', i > 0 && '-ml-3', i === 0 ? 'fold-first rounded-l-md' : i === 5 ? 'fold-arrow [--tip:16px]' : i % 2 ? 'fold-up' : 'fold-down')}>
                <span className={cn('absolute inset-0 origin-left transition-transform duration-500', step.fold, i > active && 'scale-x-0')} />
              </span>
            ))}
          </div>
          <Play key={active} className="flex flex-1 items-center"><Scene /></Play>
        </div>
      </div>
    </div>
  );
}
