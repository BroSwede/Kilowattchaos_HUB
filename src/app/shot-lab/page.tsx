import Lab from './lab';
import './shot-lab.css';

export const metadata = {
  title: 'Pollen Shot Lab · Kilowatt Chaos',
  description: 'Tune the StarterBot launcher and test repeatable shots into the BIOBUZZ hive.',
};
export default function ShotLabPage() { return <>
  <link rel="stylesheet" href="/hub/shell.css" precedence="default"/>
  <link rel="stylesheet" href="/hub/tour.css" precedence="default"/>
  <Lab/>
</>; }
