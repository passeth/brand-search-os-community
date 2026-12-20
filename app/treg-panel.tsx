'use client';
import {useCallback,useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Download,RefreshCw,Upload} from 'lucide-react';
import type {Brand} from '@/lib/types';
import {citedDomains,isBranded,maxMeasurementBytes,measurementEngines,pairedChange,parseMeasurement,previousMeasurement,summarizeMeasurement,type Count,type TregMeasurement} from '@/lib/measurement';

const dates=(m:TregMeasurement)=>{const f=(v:string)=>new Date(v).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'});const a=f(m.started_at),b=f(m.finished_at);return a===b?a:`${a}~${b}`;};
const share=(count:Count|undefined,field:'name'|'own')=>count?.answered?`${count[field]}/${count.answered}`:'답 없음';
const statusLabel={no_overview:'AI 개요 없음',failed:'실패',not_run:'실행 안 함'} as const;

/** Shows result files measured outside the app. Never mixed with pasted answers or API answers. */
export function TregPanel({brand,client}:{brand:Brand;client:SupabaseClient}){
 const [runs,setRuns]=useState<TregMeasurement[]>([]),[selected,setSelected]=useState(''),[unreadable,setUnreadable]=useState(0);
 const [state,setState]=useState<'loading'|'ready'|'missing'|'error'>('loading');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[issues,setIssues]=useState<string[]>([]),[file,setFile]=useState<File|null>(null);
 const load=useCallback(async()=>{
  const {data,error}=await client.from('seo_measurements').select('payload').eq('brand_id',brand.id).order('finished_at',{ascending:false}).limit(12);
  if(error){setState(error.code==='42P01'||error.code==='PGRST205'?'missing':'error');return;}
  const readable=data.flatMap(row=>{try{return [parseMeasurement(row.payload)];}catch{return [];}});
  setRuns(readable);setUnreadable(data.length-readable.length);setState('ready');
 },[client,brand.id]);
 useEffect(()=>{void load();},[load]);
 async function upload(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy||!file)return;
  const form=e.currentTarget;setMessage('');setIssues([]);
  if(file.size>maxMeasurementBytes){setIssues([`파일이 너무 큽니다. 최대 ${maxMeasurementBytes/1024/1024}MB까지 가져올 수 있습니다. raw 폴더의 원문이 아니라 result.json을 선택하세요.`]);return;}
  setBusy(true);
  try{
   const {data}=await client.auth.getSession();
   const response=await fetch(`/api/measurements?brand=${encodeURIComponent(brand.id)}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${data.session?.access_token??''}`},body:await file.text()});
   const result=await response.json();
   if(!response.ok){setIssues(result.issues??[result.error??'파일을 가져오지 못했습니다.']);return;}
   setMessage(result.status==='created'?'측정 결과를 저장했습니다.':result.status==='updated'?'이어서 측정한 결과로 바꿨습니다.':'이미 가져온 파일입니다. 바뀐 것이 없습니다.');
   setSelected(result.runId);setFile(null);form.reset();await load();
  }catch{setIssues(['서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요. 같은 파일을 다시 올려도 중복 저장되지 않습니다.']);}
  finally{setBusy(false);}
 }
 const current=runs.find(r=>r.run_id===selected)??runs[0],previous=current?previousMeasurement(runs,current):null;
 const now=current?summarizeMeasurement(current):[],before=new Map(previous?summarizeMeasurement(previous).map(s=>[s.engine,s]):[]);
 const wording=(m:TregMeasurement)=>m.questions.map(q=>q.text).sort().join('\n'),sameQuestions=!!current&&!!previous&&wording(current)===wording(previous);
 const branded=now.filter(s=>s.branded.answered),sources=current?citedDomains(current):[];
 return <section className="panel treg-panel" data-treg={state}>
  <div className="panel-heading"><div><h2>Treg 자동 측정 <span className="subtle-badge">추천</span></h2><p>내 컴퓨터에서 측정한 결과 파일(result.json)을 올리면 지난 실행과 나란히 보여줍니다.</p></div>
   {runs.length>1&&<select aria-label="측정 실행 선택" value={current?.run_id} onChange={e=>setSelected(e.target.value)}>{runs.map(r=><option key={r.run_id} value={r.run_id}>{dates(r)} · 질문 {r.questions.length}개</option>)}</select>}</div>
  {state==='missing'?<p className="method-note" role="status">데이터베이스에 측정 결과 표가 없습니다. 설치 가이드의 ‘업데이트’ 절차대로 20261220150000_treg_measurements.sql을 적용하면 사용할 수 있습니다. 다른 기능은 그대로 쓸 수 있습니다.</p>:<>
  <form className="treg-upload" onSubmit={upload}><label>측정 결과 파일<input type="file" accept=".json,application/json" onChange={e=>{setFile(e.target.files?.[0]??null);setIssues([]);setMessage('');}}/></label><button className="button dark" disabled={busy||!file}>{busy?<RefreshCw className="spin" size={14}/>:<Upload size={14}/>}결과 가져오기</button></form>
  {message&&<div className="notice" role="status">{message}</div>}
  {!!issues.length&&<div className="notice" role="alert"><div><b>파일을 저장하지 않았습니다.</b><ul>{issues.map(i=><li key={i}>{i}</li>)}</ul></div></div>}
  {state==='error'&&<div className="notice" role="alert">저장된 측정 결과를 불러오지 못했습니다. 새로고침하세요.</div>}
  {!!unreadable&&<p className="method-note">읽을 수 없는 측정 기록 {unreadable}건은 표시하지 않았습니다.</p>}
  {state==='ready'&&!current&&<div className="empty compact"><h3>아직 가져온 측정 결과가 없습니다.</h3><p>터미널에서 <code>npm run measure -- --dry-run</code>으로 예상 비용부터 확인하세요. 이 명령은 돈이 들지 않습니다. 방법은 저장소의 docs/SETUP.md ‘선택: Treg 자동 측정’에 있습니다.</p></div>}
  {current&&<>
   <p className="treg-caption">브랜드 이름이 없는 질문 · 이번 {dates(current)} / 지난번 {previous?dates(previous):'없음'}</p>
   {!!previous&&!sameQuestions&&<p className="method-note">두 실행의 질문이 서로 다릅니다. 앞의 두 칸은 그대로 비교하지 말고 ‘두 번 모두 답이 온 같은 질문’ 칸을 보세요.</p>}
   <div className="monitor-table-wrap"><table className="monitor-table"><thead><tr><th>엔진</th><th>이름이 나온 답변</th><th>우리 사이트를 인용한 답변</th><th>두 번 모두 답이 온 같은 질문</th><th>답이 없는 질문</th></tr></thead><tbody>{now.map(s=>{
    const old=before.get(s.engine),pair=previous&&old?pairedChange(current,previous,s.engine):null,info=measurementEngines[s.engine];
    const missing=[s.failed&&`실패 ${s.failed}`,s.noOverview&&`AI 개요 없음 ${s.noOverview}`,s.notRun&&`실행 안 함 ${s.notRun}`].filter(Boolean).join(' · ');
    return <tr key={s.engine}><th>{info.label}<small className="domain-list">{info.surface}</small></th><td><b>{share(s.discovery,'name')}</b><small className="domain-list">지난번 {old?share(old.discovery,'name'):'기록 없음'}</small></td><td><b>{share(s.discovery,'own')}</b><small className="domain-list">지난번 {old?share(old.discovery,'own'):'기록 없음'}</small></td><td>{!pair?'비교할 실행 없음':pair.questions?<>{pair.questions}개 중 이름 {pair.nameBefore}→{pair.nameAfter}<br/>인용 {pair.ownBefore}→{pair.ownAfter}</>:'없음'}</td><td>{missing||'없음'}</td></tr>;})}</tbody></table></div>
   <div className="method-note"><p>분모는 답이 온 질문 수입니다. 실패한 질문과 AI 개요가 나오지 않은 질문은 ‘언급 안 됨’으로 세지 않습니다. 질문과 엔진마다 답을 한 번만 받은 표본이라 작은 차이는 우연일 수 있습니다.</p><p>로그인하지 않은 화면의 답변이라 로그인한 고객이 보는 답과 다를 수 있습니다. Perplexity는 소비자 화면이 아니라 API 모델의 답입니다. 직접 붙여넣은 답변과 고급 API 측정에는 합산하지 않습니다.</p></div>
   {!previous&&runs.length>1&&<p className="method-note">이 실행보다 앞선 실행 중 브랜드 이름·도메인·국가·언어 설정이 같은 것이 없어 비교하지 않았습니다.</p>}
   <div className="padded">
    {!!branded.length&&<details><summary>브랜드 이름이 들어간 질문 (따로 집계)</summary><div className="monitor-table-wrap"><table className="monitor-table"><thead><tr><th>엔진</th><th>이름이 나온 답변</th><th>우리 사이트를 인용한 답변</th></tr></thead><tbody>{branded.map(s=>{const old=before.get(s.engine);return <tr key={s.engine}><th>{measurementEngines[s.engine].label}</th><td>{share(s.branded,'name')}<small className="domain-list">지난번 {old?share(old.branded,'name'):'기록 없음'}</small></td><td>{share(s.branded,'own')}<small className="domain-list">지난번 {old?share(old.branded,'own'):'기록 없음'}</small></td></tr>;})}</tbody></table></div></details>}
    <details><summary>질문별 결과</summary><div className="monitor-table-wrap"><table className="monitor-table"><thead><tr><th>질문</th>{current.engines.map(e=><th key={e}>{measurementEngines[e].label}</th>)}</tr></thead><tbody>{current.questions.map(q=><tr key={q.id}><th>{q.id}. {q.text}{isBranded(q.text,current.brand.names)&&<small className="domain-list">브랜드 이름 포함</small>}</th>{current.engines.map(e=>{const r=current.results.find(r=>r.question_id===q.id&&r.engine===e);return <td key={e}>{!r?'—':r.status!=='answered'?statusLabel[r.status]:<>이름 {r.name_mentioned?'있음':'없음'}<br/>인용 {r.own_cited?'있음':'없음'}{!!r.competitors_mentioned.length&&<small className="domain-list">비교 브랜드: {r.competitors_mentioned.join(', ')}</small>}</>}</td>;})}</tr>)}</tbody></table></div></details>
    <details><summary>답변이 인용한 사이트 {sources.length?`상위 ${sources.length}곳`:'없음'}</summary><ul className="treg-sources">{sources.map(s=><li key={s.domain}><b>{s.domain}</b>{s.own&&<span className="subtle-badge">우리 사이트</span>} 답변 {s.answers}개</li>)}</ul></details>
    <div className="treg-foot"><span>비용 ${current.cost.charged_usd.toFixed(4)}{current.cost.uncertain_usd>0&&` (확정되지 않은 금액 최대 $${current.cost.uncertain_usd.toFixed(4)} 별도)`} · 유료 호출 {current.cost.calls}회 · {current.country}/{current.language} · 실행 {current.run_id}</span><button className="text-button" onClick={()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download=`treg-${current.run_id}.json`;a.click();URL.revokeObjectURL(u);}}>이 결과 저장<Download size={13}/></button></div>
   </div>
  </>}
  </>}
 </section>;
}
