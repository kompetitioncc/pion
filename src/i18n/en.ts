// English dictionary: Polish source string → English. Split by area; a key missing here is shown in Polish.
import UI from './en-ui';
import ENGINE from './en-engine';
import PLAN from './en-plan';
import LEGAL from './en-legal';

const EN: Record<string, string> = { ...UI, ...ENGINE, ...PLAN, ...LEGAL };
export default EN;
