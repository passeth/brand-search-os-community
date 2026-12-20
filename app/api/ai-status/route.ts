import {authorize,apiError} from '@/lib/auth';
import {gatewayConfigured,preflightCollectorCredits,type AiStatus} from '@/lib/collector-health';
export const runtime='nodejs';
export const maxDuration=20;
export const dynamic='force-dynamic';

/** Members only. Without a Gateway credential this makes no external request. */
export async function GET(request:Request) {
 try {
  await authorize(request);
  const cronConfigured=!!process.env.CRON_SECRET;
  if(!gatewayConfigured(request))return Response.json({state:'not_connected',message:'',cronConfigured} satisfies AiStatus);
  const credits=await preflightCollectorCredits();
  return Response.json((credits.ok?{state:'ready',message:'',cronConfigured}:{state:'unavailable',message:credits.error.message,cronConfigured}) satisfies AiStatus);
 } catch(e) {return apiError(e);}
}
