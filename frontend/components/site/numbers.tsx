import { cn } from '@/lib/cn';
import { APPLICATION_LABEL, STAGES } from '@/lib/labels';
import { Play } from './play';
import { after } from './scenes';

const KEY = [['Time to hire', '19 days', 'Median of 8 hires'], ['Offers accepted', '89%', '8 accepted, 1 declined'], ['Interviews held', '41', '6 more are planned'], ['Interview rating', '4.1 of 5', 'From interviewers’ feedback']];
const SOURCES = [['Referral', 9, 3], ['Careers page', 34, 3], ['LinkedIn', 52, 2], ['Newsletter', 14, 0]] as const;
const REACHED = [109, 71, 44, 28, 9, 8];

/** An example report, built like the real one. */
export function Numbers() {
  return (
    <>
      <dl className="mt-12 grid grid-cols-2 gap-x-8 gap-y-8 lg:grid-cols-4">
        {KEY.map(([label, value, note]) => <div key={label} className="border-l-3 border-green pl-4"><dt className="text-slate">{label}</dt><dd><span className="block font-display text-2xl font-extrabold">{value}</span><span className="text-slate">{note}</span></dd></div>)}
      </dl>
      <div className="mt-16 grid gap-x-16 gap-y-14 lg:grid-cols-2">
        <Play>
          <h3 className="text-xl">Where people come from</h3>
          <table className="mt-4 w-full text-left text-base">
            <thead className="text-sm text-slate"><tr><th scope="col" className="w-32 pb-3 font-medium">Source</th><th scope="col" className="pb-3 font-medium">Applied</th><th scope="col" className="w-16 pb-3 font-medium sm:w-28">Hired</th></tr></thead>
            <tbody>
              {SOURCES.map(([name, applied, hired], i) => (
                <tr key={name} className="border-t border-line">
                  <th scope="row" className="h-14 pr-3 font-semibold">{name}</th>
                  <td className="pr-5"><span className="flex items-center gap-3"><span style={{ ...after(i * 0.12), width: `calc((100% - 2.5rem) * ${applied / 52})` }} className="h-5 origin-left animate-fill rounded-r-sm bg-mint" /><span className="tabular">{applied}</span></span></td>
                  <td><span className="flex items-center gap-1"><span className="tabular w-5 font-semibold">{hired}</span>{Array.from({ length: hired }, (_, n) => <span key={n} aria-hidden style={after(0.7 + i * 0.12 + n * 0.12)} className="size-4 animate-pop rounded-sm bg-forest max-sm:hidden" />)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Play>
        <Play>
          <h3 className="text-xl">How far applicants get</h3>
          <ul className="mt-4 text-base">
            {STAGES.map((stage, i) => (
              <li key={stage} className={cn('grid h-[3.05rem] grid-cols-[7rem_1fr] items-center gap-3', i > 0 && 'border-t border-line')}>
                <span className="font-semibold">{APPLICATION_LABEL[stage]}</span>
                <span className="flex items-center gap-3"><span style={{ ...after(i * 0.12), width: `calc((100% - 3rem) * ${REACHED[i] / REACHED[0]})` }} className="h-5 origin-left animate-fill rounded-r-sm bg-forest" /><span className="tabular">{REACHED[i]}</span></span>
              </li>
            ))}
          </ul>
        </Play>
      </div>
      <p className="mt-10 max-w-3xl text-base text-slate">Example numbers. Reports also show new applications over time, results for each job, the most common skills and how long open requests have been waiting. Filter by period or job, and export as CSV.</p>
    </>
  );
}
