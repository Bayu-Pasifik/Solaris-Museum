import type { Skill } from '../../lib/profiles'

/** One move of the model on the stage, with the words about it. */
export type Step =
  | { kind: 'ready'; label: string }
  | { kind: 'attack' | 'burst'; label: string; skill: Skill; lead: string }
  | { kind: 'rest'; label: string; skills: Skill[] }

/** The first line of a skill description that is not a heading. */
const lead = (text: string) =>
  text
    .split('\n')
    .find((line) => line.trim() && !line.startsWith('# '))
    ?.replace(/<[^>]*>/g, '') ?? ''

/** The steps that this character has something for. */
export function stepsOf(skills: Skill[]) {
  const attack = skills.find((skill) => skill.type === 'Normal Attack')
  const burst = skills.find((skill) => skill.type === 'Resonance Liberation')
  const rest = skills.filter((skill) => skill !== attack && skill !== burst)
  const steps: Step[] = [{ kind: 'ready', label: 'Stance' }]
  if (attack) {
    steps.push({ kind: 'attack', label: 'Attack', skill: attack, lead: lead(attack.description) })
  }
  if (burst) {
    steps.push({ kind: 'burst', label: 'Burst', skill: burst, lead: lead(burst.description) })
  }
  if (rest.length) steps.push({ kind: 'rest', label: 'Full kit', skills: rest })
  return steps
}
