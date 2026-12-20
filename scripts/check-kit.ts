// npm run kit:check [-- --folder my-business]. Local files only: no network, no keys.
import {parseArgs} from 'node:util';
import {checkKit,kitReportText} from '../lib/kit-check';
const {values}=parseArgs({options:{folder:{type:'string',default:'my-business'}}});
const report=checkKit(process.cwd(),values.folder);
console.log(kitReportText(report,values.folder));
process.exitCode=report.errors.length?1:0;
