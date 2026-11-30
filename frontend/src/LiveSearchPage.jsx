import { useEffect, useRef, useState } from 'react'
import { AlertCircle, ArrowRight, CheckCircle2, Circle, LoaderCircle, RotateCcw, Search, ShieldCheck } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { regions } from './data'
import { researchCandidate } from './researchApi'
import ResearchReport from './ResearchReport'

const progressSteps = [
  [0, 'Searching the public web for sources'],
  [3500, 'Searching official sources (ECP, National and Provincial Assemblies)'],
  [7000, 'Extracting source-linked claims with AI'],
  [12000, 'Linking each claim to its source and checking labels'],
]

export function HomeSearchBox() {
  const navigate = useNavigate()
  const [candidateName, setCandidateName] = useState('')
  const [region, setRegion] = useState('')
  const [error, setError] = useState('')

  function submit(event) {
    event.preventDefault()
    if (candidateName.trim().length < 2) {
      setError('Enter a candidate name with at least 2 characters.')
      return
    }
    const params = new URLSearchParams({ candidate: candidateName.trim(), submit: '1' })
    if (region) params.set('region', region)
    navigate(`/research?${params.toString()}`)
  }

  return <form className="hero-search-group" onSubmit={submit}>
    <label className="search-wrap"><Search size={19} className="search-icon"/><input value={candidateName} maxLength={120} onChange={(event) => { setCandidateName(event.target.value); setError('') }} placeholder="Search candidate name..." aria-label="Search candidate name"/></label>
    <label className="region-field"><span>Pakistan · Region (optional)</span><select value={region} onChange={(event) => setRegion(event.target.value)} aria-label="Optional Pakistan region"><option value="">All regions</option>{regions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
    <button className="btn btn-primary" type="submit">Search <ArrowRight size={16}/></button>
    {error && <span className="home-search-error" role="alert">{error}</span>}
  </form>
}

export function ResearchProgress({ steps = progressSteps, title = 'Researching… usually 10–25 seconds' }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const started = Date.now()
    const timer = setInterval(() => setElapsed(Date.now() - started), 500)
    return () => clearInterval(timer)
  }, [])
  const activeIndex = steps.reduce((index, [at], position) => elapsed >= at ? position : index, 0)
  return <div className="research-progress research-progress-steps" role="status" aria-live="polite">
    <div className="research-progress-title"><span className="research-spinner"/><b>{title}</b><span className="research-progress-time">{Math.floor(elapsed / 1000)}s</span></div>
    <ol>{steps.map(([, label], position) => <li key={label} className={position < activeIndex ? 'is-done' : position === activeIndex ? 'is-active' : ''}>
      {position < activeIndex ? <CheckCircle2 size={15}/> : position === activeIndex ? <LoaderCircle size={15} className="spin"/> : <Circle size={15}/>}{label}
    </li>)}</ol>
  </div>
}

export default function LiveSearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [candidateName, setCandidateName] = useState(() => searchParams.get('candidate') || '')
  const [region, setRegion] = useState(() => searchParams.get('region') || '')
  const [requestState, setRequestState] = useState('idle')
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const automaticSearch = useRef('')

  async function runSearch(name = candidateName, selectedRegion = region) {
    const normalizedName = name.trim()
    if (normalizedName.length < 2) {
      setError('Enter a candidate name with at least 2 characters.')
      setRequestState('error')
      setReport(null)
      return
    }
    setCandidateName(normalizedName)
    setError('')
    setReport(null)
    setRequestState('loading')
    try {
      const result = await researchCandidate(normalizedName, selectedRegion)
      setReport(result)
      setRequestState(result.status === 'no_sources_found' || result.sourceCount === 0 ? 'empty' : result.extractionStatus === 'failed' ? 'partial' : 'success')
    } catch (requestError) {
      setError(requestError.message || 'Candidate research could not be completed. Try again later.')
      setRequestState('error')
    }
  }

  useEffect(() => {
    const candidate = searchParams.get('candidate') || ''
    const selectedRegion = searchParams.get('region') || ''
    if (searchParams.get('submit') !== '1' || !candidate) return
    const key = `${candidate}\u0000${selectedRegion}`
    if (automaticSearch.current === key) return
    automaticSearch.current = key
    void runSearch(candidate, selectedRegion)
    setSearchParams({ candidate, ...(selectedRegion ? { region: selectedRegion } : {}) }, { replace: true })
  }, [])

  const loading = requestState === 'loading'
  return <main className="page-shell">
    <div className="breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">›</span> Research</div>
    <div className="page-intro"><div className="eyebrow">CANDIDATE RESEARCH · PAKISTAN</div><h1>Who would you like to learn about?</h1><p>Search by the candidate’s full name. Selecting a region is optional but helps when names are common.</p></div>
    <div className="research-transparency-note"><ShieldCheck size={17}/><span>Research uses retrieved public sources. AI-extracted claims are not independently verified and are not voting recommendations. <Link to="/methodology">How it works</Link></span></div>
    <form className="research-search" onSubmit={(event) => { event.preventDefault(); if (!loading) void runSearch() }}>
      <Search size={19}/><input value={candidateName} maxLength={120} disabled={loading} onChange={(event) => { setCandidateName(event.target.value); setError('') }} placeholder="Enter a candidate's full name" aria-label="Candidate name"/>
      <label className="region-field"><span>Pakistan region (optional)</span><select aria-label="Filter by Pakistan region, optional" value={region} disabled={loading} onChange={(event) => setRegion(event.target.value)}><option value="">All Pakistan</option>{regions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? 'Researching…' : 'Search'} <ArrowRight size={16}/></button>
    </form>
    {error && <div className="form-error research-error" role="alert"><AlertCircle size={15}/><span>{error}</span>{candidateName.trim().length >= 2 && <button type="button" className="text-link" onClick={() => void runSearch()}><RotateCcw size={14}/> Try again</button>}</div>}
    {loading && <ResearchProgress/>}
    {requestState === 'idle' && !report && <div className="research-empty-state"><Search size={22}/><div><b>Start with a name</b><p>Try a current or former member of a National or Provincial Assembly. Reports are generated live from public sources and kept for about 15 minutes.</p></div></div>}
    {requestState === 'empty' && <div className="research-empty-state" role="status"><Search size={22}/><div><b>No usable research sources found</b><p>Try another spelling or search without a region. No candidate details have been created.</p></div></div>}
    {requestState === 'success' && report && <div className="research-success-message" role="status"><CheckCircle2 size={17}/>Report generated for {report.candidateName} from {report.sourceCount} retrieved {report.sourceCount === 1 ? 'source' : 'sources'}.</div>}
    {report && <ResearchReport report={report}/>}
  </main>
}
