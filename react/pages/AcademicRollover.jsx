import { useCascadingFilters } from '../utils/useCascadingFilters.js';
import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Download, RefreshCw, Lock, Play } from 'lucide-react';
import Breadcrumb from '../components/Breadcrumb';
import ActionDialog from '../components/ActionDialog';
import { TableControls, SortableHeader, Pagination } from '../components/TableControls';
import { matchesSearch, option, pageRows, sortedRows } from '../utils/listTools';
import { cataloguePath } from '../utils/catalogueRoutes';
import { navigate } from '../utils/navigation';
import './AcademicRollover.css';

const labels = { current:'Current', locked:'Locked', upcoming:'Upcoming', unavailable:'Unavailable', ready:'Ready to copy', existing:'Already exists', blocked:'Needs attention', pending:'Queued', copied:'Copied', complete:'Complete' };
const date = value => value ? new Date(Number(value)*1000).toLocaleString() : '—';
const defaults = { search:'', status:'all', sort:'fullname', direction:'asc', page:0, pagesize:20 };
function csvCell(value) {
    let text=String(value??'');
    if(/^\s*[=+\-@＝＋－＠]/.test(text)||/^[\t\r\n]/.test(text)) text="'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
}
function downloadReport(rows,source,target) {
    const data=[['sourceyear','targetyear','fullname','sourcecategory','destinationcategory','status','details'],...rows.map(r=>[source,target,r.fullname,r.sourcepath,r.targetpath,labels[r.status]||r.status,r.message])];
    const url=URL.createObjectURL(new Blob(['\uFEFF',data.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='learningplex-academic-year-rollover-report.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Report({rows,source,target}) {
    const [q,setQ]=useState(defaults);
    const update=patch=>setQ(old=>({...old,...patch,page:0}));
    const facet = useCascadingFilters(

        q,

        setQ,

        [

            {

                key: 'status',

                label: 'Copy Status',

                all: 'all',

                options: [

                    option('all', 'All Statuses'),

                    ...[

                        'ready',

                        'pending',

                        'copied',

                        'existing',

                        'blocked'

                    ].map(v => option(v, labels[v]))

                ]

            }

        ],

        state => rows.filter(r =>

            (

                state.status === 'all'

                || r.status === state.status

            )

            && matchesSearch(

                state.search,

                r.fullname,

                r.sourcepath,

                r.targetpath,

                r.message

            )

        )

    );


    const filtered = sortedRows(

        facet.result,

        q.sort,

        q.direction

    );


    const paged = pageRows(

        filtered,

        facet.query.page,

        q.pagesize

    );


    return <div className="card lfm-staff-panel lfm-rollover-report">
        <div className="card-body lfm-table-toolbar"><div><h2 className="lfm-section-title">Course Copy Report</h2><p className="small text-muted mb-0">{source} → {target} · {filtered.length} of {rows.length} courses</p></div><button type="button" className="btn btn-outline-secondary lfm-inline-button" onClick={()=>downloadReport(rows,source,target)}><Download size={16}/> Download Report</button></div>
        <TableControls search={q.search} onSearch={search=>update({search})} placeholder="Search courses or category paths..." filters={facet.controls} pageSize={q.pagesize} onPageSize={pagesize=>update({pagesize})} onReset={()=>setQ(defaults)}/>
        <div className="table-responsive"><table className="table table-hover align-middle mb-0 lfm-staff-table"><thead><tr>{[['Course','fullname'],['Source Category','sourcepath'],['Destination Category','targetpath'],['Status','status']].map(([label,field])=><SortableHeader key={field} label={label} field={field} sortKey={q.sort} direction={q.direction} onSort={(sort,direction)=>update({sort,direction})}/>)}<th scope="col">Details</th></tr></thead><tbody>{paged.rows.map(r=><tr key={r.sourceid}><td><strong>{r.fullname}</strong></td><td>{r.sourcepath||'—'}</td><td>{r.targetpath||'—'}</td><td className={r.status==='blocked'?'text-danger':r.status==='copied'?'text-success':''}>{labels[r.status]||r.status}</td><td>{r.message}</td></tr>)}{!paged.rows.length&&<tr><td colSpan={5} className="lfm-empty">No matching courses.</td></tr>}</tbody></table></div>
        <Pagination page={paged.page} pageSize={q.pagesize} total={filtered.length} noun="courses" onPage={page=>setQ(old=>({...old,page}))}/>
    </div>;
}
export default function AcademicRollover({api,initialYearId='',initialSemesterId='',initialArchived=false}) {
    const [data,setData]=useState(null),[runid,setRunid]=useState(''),[busy,setBusy]=useState(false),[dialog,setDialog]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
    const backPath=cataloguePath(initialYearId,initialSemesterId,initialArchived);
    useEffect(()=>{let active=true;api('rolloverstatus').then(d=>{if(active)setData(d);}).catch(e=>{if(active)setDialog({type:'error',message:e.message});}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[api]);
    const latest=data?.runs?.[0];
    const current=data?.years.find(y=>y.id===data.currentyearid);
    const viewed=data?.runs.find(r=>String(r.id)===runid)||latest;
    async function request(action,params={},kind='refresh') {
        if(busy)return;
        setBusy(true);setError('');
        try {
            const response=await api(action,params);
            setData(response);setRunid('');
            setDialog((kind==='retry'||kind==='process')?{type:'done',message:'The next batch has been processed. Review the copy report for remaining items.'}:null);
        } catch(e) {if(kind==='retry'||kind==='process')setError(e.message);else setDialog({type:'error',message:e.message});}
        finally {setBusy(false);}
    }
    return <><Breadcrumb title="Academic Year Rollover" backPath={backPath}/><header className="lfm-page-header"><h1>Academic Year Rollover</h1><p>Monitor automatic catalogue copying and historical LearningPlex academic-year locks.</p></header>
    <div className="lfm-catalogue-page">
        <section className="lfm-assignment-panel"><div className="lfm-academic-heading"><div className="lfm-academic-icon"><CalendarDays size={25}/></div><div><h2>Current Academic Year</h2><p>{current?.name||'No valid current academic year configured'}</p></div></div>
            <div className="lfm-rollover-years">{(data?.years||[]).slice().sort((a,b)=>a.startyear-b.startyear).map(y=><div key={y.id}><strong>{y.name}</strong><span className={y.status==='current'?'text-success':'text-muted'}>{y.status==='locked'&&<Lock size={14}/>} {labels[y.status]||y.status}</span></div>)}</div>
            <p className="small text-muted mb-0 mt-3">Only the current year permits assignment or unassignment. Previous catalogues are read-only. Upcoming catalogues may be prepared in advance.</p>
            <p className="small text-muted mb-0 mt-2">The current academic year is selected only in Site administration → Plugins → Local plugins → Faculty &amp; Course Assignment settings. Saving a new year automatically queues rollover. This page is for monitoring copy history and processing or retrying queued records.</p>
            {latest&&latest.status!=='complete'&&<p className="small text-warning mt-2 mb-0">Finish the current rollover before selecting another academic year in settings.</p>}
        </section>
        {loading&&!data&&!dialog&&<div className="lfm-loading" role="status">Loading academic-year information...</div>}
        {!loading&&!data&&<button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={()=>request('rolloverstatus')}>Reload Academic Information</button>}
        {data&&<section className="lfm-assignment-panel"><div className="lfm-assignment-toolbar"><div><h2>Rollover History</h2><p>Recorded outcomes are retained so retries do not duplicate copied courses.</p></div><button type="button" className="btn btn-outline-secondary lfm-inline-button" disabled={busy} onClick={()=>request('rolloverstatus')}><RefreshCw size={16}/> Refresh Status</button></div>
            {viewed?<><div className="lfm-form-field"><label htmlFor="lfm-rollover-run">View Rollover Report for</label><select className="form-select" id="lfm-rollover-run" disabled={busy} value={String(viewed.id)} onChange={e=>setRunid(e.target.value)}>{data.runs.map(r=><option key={r.id} value={r.id}>{r.targetname}</option>)}</select></div><div className="lfm-rollover-metrics mt-3">{['copied','existing','pending','blocked'].map(k=><div key={k}><strong>{viewed.counts[k]||0}</strong><span>{labels[k]}</span></div>)}</div><p className="small text-muted mt-3">{labels[viewed.status]} · Started {date(viewed.timecreated)} · Last updated {date(viewed.timemodified)}</p>
            {data.canactivate&&viewed.id===latest.id&&<div className="lfm-page-actions">{viewed.status==='pending'&&<button type="button" className="btn btn-primary lfm-inline-button" disabled={busy} onClick={()=>{setError('');setDialog({type:'process'});}}><Play size={16}/> Process Next Batch</button>}{Number(viewed.sourceyear)>0&&viewed.status!=='pending'&&<button type="button" className="btn btn-outline-secondary lfm-inline-button" disabled={busy} onClick={()=>{setError('');setDialog({type:'retry'});}}><RefreshCw size={16}/> Retry / Check for Newly Imported Source Courses</button>}</div>}</>:<p className="text-muted mb-0">No rollover has been recorded yet.</p>}
        </section>}
        {viewed&&<Report key={`run-${viewed.id}`} rows={viewed.rows} source={viewed.sourcename} target={viewed.targetname}/>}
        <div><button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={()=>navigate(backPath)}>Back to Course Catalogue</button></div>
    </div>
    {dialog&&<ActionDialog title={dialog.type==='retry'?'Confirm Rollover Retry':dialog.type==='process'?'Confirm Next Copy Batch':dialog.type==='done'?'Rollover Updated':'Unable to Complete Request'} onClose={()=>{setDialog(null);setError('');}} onConfirm={dialog.type==='retry'?()=>request('rolloverretry',{runid:Number(viewed.id)},'retry'):dialog.type==='process'?()=>request('rolloverprocess',{},'process'):undefined} confirmLabel={dialog.type==='process'?'Confirm Copy':'Confirm Retry'} busy={busy} error={error}>
        {dialog.type==='retry'?<p>Retry unresolved records and check for newly registered source courses. Successfully copied or previously existing destinations will not be recreated or overwritten.</p>:dialog.type==='process'?<p>Process up to 50 queued course catalogue entries now? Existing destination courses will remain unchanged.</p>:<p>{dialog.message}</p>}
    </ActionDialog>}
    </>;
}
