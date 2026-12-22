import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from 'recharts';
import { Link } from 'react-router';
import type { Skill } from '@/lib/skills';

/**
 * Six-axis skill radar. One series, so there is no legend; exact values are listed under the
 * chart, which also serves as the table view and links to the training for each skill.
 */
export function SkillRadar({ skills }: { skills: Skill[] }) {
  return (
    <div>
      <div dir="ltr" className="mx-auto h-64 w-full max-w-sm" role="img" aria-label={skills.map((s) => `${s.name} ${s.value}`).join('، ')}>
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={skills} outerRadius="70%" margin={{ top: 6, right: 24, bottom: 6, left: 24 }}>
            <PolarGrid stroke="#4a4743" gridType="polygon" />
            <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} tickCount={5} />
            <PolarAngleAxis dataKey="name" tick={{ fill: '#cfccc7', fontSize: 13, fontWeight: 700, fontFamily: "'Cairo Variable', sans-serif" }} />
            <Radar dataKey="value" stroke="#81b64c" strokeWidth={2} fill="#81b64c" fillOpacity={0.28} dot={{ r: 4, fill: '#81b64c', stroke: '#21201d', strokeWidth: 2 }} isAnimationActive={false} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
        {skills.map((s) => (
          <li key={s.id}>
            <Link to={s.link} className="flex min-h-9 items-center gap-1.5 rounded-md px-1.5 text-sm hover:bg-white/6">
              <span className="min-w-0 flex-1 whitespace-nowrap">{s.name}</span>
              <span
                className={`num shrink-0 text-end font-extrabold ${s.measured ? 'text-ink' : 'text-mute'}`}
                title={s.measured ? undefined : 'قيمة تقديرية حتى تكمل تمارين ومباريات أكثر'}
              >
                {s.value}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {skills.some((s) => !s.measured) && (
        <p className="mt-2 text-center text-xs text-mute">الأرقام الرمادية تقديرية من تقييمك حتى تكمل مباريات وتمارين أكثر.</p>
      )}
    </div>
  );
}
