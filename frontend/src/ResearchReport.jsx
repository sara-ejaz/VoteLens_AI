import { AlertTriangle, Clock, ExternalLink, FileText, Landmark, ShieldCheck } from 'lucide-react'

export const sections = [
  ['candidateIdentity', 'Candidate identity'],
  ['education', 'Education'],
  ['politicalHistory', 'Political history'],
  ['achievements', 'Documented achievements and work'],
  ['legalHistory', 'Legal history'],
  ['assets', 'Publicly disclosed assets'],
  ['manifestoAndPromises', 'Manifesto and public promises'],
  ['politicalIssueFocus', 'Political focus and public issues'],
]

const claimKinds = {
  reported_claim: 'Reported claim',
  public_statement: 'Public statement',
  promise: 'Promise',
  policy: 'Policy',
  documented_record: 'Documented record · not independently verified',
  documented_achievement: 'Documented achievement · not independently verified',
}

export function safeSourceUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function SourceTypeBadge({ type }) {
  if (type === 'official') return <span className="research-source-type is-official"><Landmark size={12}/> Official source</span>
  if (type === 'secondary') return <span className="research-source-type">Reviewed publisher</span>
  return <span className="research-source-type is-unclassified">Unclassified web source</span>
}

function SourceDetails({ claim, sourceType }) {
  const url = safeSourceUrl(claim.sourceUrl)
  return <div className="research-claim-source">
    <div className="research-source-meta">
      <b>{claim.sourceTitle || 'Retrieved source'} <SourceTypeBadge type={sourceType}/></b>
      <span>{claim.publisher || 'Publisher not provided'}{claim.publicationDate ? ` · ${claim.publicationDate}` : ' · Publication date not available'}{claim.sourceId ? ` · ${claim.sourceId}` : ''}</span>
    </div>
    {url ? <a href={url} target="_blank" rel="noreferrer" aria-label={`Open source: ${claim.sourceTitle || url}`}>
      Open source <ExternalLink size={14}/>
    </a> : <span className="research-no-link">Source link unavailable</span>}
  </div>
}

function LegalFields({ claim }) {
  const fields = [
    ['Court', claim.court],
    ['Case category', claim.caseCategory],
    ['Filing date', claim.filingDate],
    ['Outcome', claim.outcome],
    ['Status as of', claim.statusAsOf],
  ].filter(([, value]) => typeof value === 'string' && value.trim())
  if (!fields.length) return null
  return <dl className="research-legal-fields">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}

const legalStatusText = {
  Allegation: 'Allegation · not a proven crime',
  'Under Investigation': 'Under investigation · not a charge or conviction',
  Charged: 'Charged · not a conviction',
  'Unable to Verify': 'Current status unable to verify',
}

// Shown only when the backend attached a freshness assessment (comparison reports).
function FreshnessBadge({ freshness }) {
  if (!freshness || freshness.status === 'recent') return null
  if (freshness.status === 'undated') return <span className="research-freshness"><Clock size={12}/> Date unknown · may be outdated</span>
  const basis = freshness.basis === 'statusAsOf' ? 'status as of' : freshness.basis === 'mentionedYear' ? 'source date unknown; refers to' : 'published'
  return <span className="research-freshness"><Clock size={12}/> Possibly outdated · {basis} {freshness.date}</span>
}

export function ClaimCard({ claim, sectionKey, sourceType }) {
  const legalStatus = sectionKey === 'legalHistory' ? (claim.legalStatus || 'Unable to Verify') : null
  const kind = claimKinds[claim.kind] || claim.kind?.replaceAll('_', ' ')
  return <article className="research-claim-card">
    <div className="research-claim-labels">
      {legalStatus ? <span className={`research-legal-status ${['Allegation', 'Under Investigation', 'Charged'].includes(legalStatus) ? 'is-allegation' : ''}`}>
        {legalStatusText[legalStatus] || <>Source-reported status · {legalStatus}</>}
      </span> : <span className="research-claim-kind">{kind || 'Source-linked claim'}</span>}
      <span className="research-not-verified">Not independently verified</span>
      <FreshnessBadge freshness={claim.freshness}/>
    </div>
    {claim.caseTitle && <h4>{claim.caseTitle}</h4>}
    <p className="research-claim-text">{claim.text}</p>
    {sectionKey === 'legalHistory' && <LegalFields claim={claim}/>}
    {sectionKey === 'politicalIssueFocus' && claim.issue && <p className="research-extra-field"><b>Issue:</b> {claim.issue}</p>}
    {sectionKey === 'politicalIssueFocus' && claim.discussionFrequency && <p className="research-extra-field"><b>Discussion frequency:</b> {claim.discussionFrequency}</p>}
    <SourceDetails claim={claim} sourceType={sourceType}/>
  </article>
}

export function SourcesList({ sources = [], summaryId = 'research-sources', title = 'All retrieved sources' }) {
  if (!sources.length) return null
  return <details className="research-sources-list">
    <summary id={summaryId}><FileText size={16}/> {title} ({sources.length})</summary>
    <ul>{sources.map((source) => {
      const url = safeSourceUrl(source.url)
      return <li key={source.sourceId || source.url}>
        <div><b>{source.title || 'Retrieved source'} <SourceTypeBadge type={source.sourceType}/></b><span>{source.publisher || 'Publisher not provided'}{source.publicationDate ? ` · ${source.publicationDate}` : ' · Publication date not available'}{source.sourceId ? ` · ${source.sourceId}` : ''}{source.retrievedAt ? ` · Retrieved ${source.retrievedAt}` : ''}</span></div>
        {url ? <a href={url} target="_blank" rel="noreferrer">Open source <ExternalLink size={13}/></a> : <span>Link unavailable</span>}
      </li>
    })}</ul>
  </details>
}

export default function ResearchReport({ report }) {
  const extractionFailed = report.status === 'search_succeeded_extraction_failed' || report.extractionStatus === 'failed'
  const noSources = report.status === 'no_sources_found' || report.sourceCount === 0
  const sourceTypes = new Map((report.sources || []).map((source) => [source.sourceId, source.sourceType]))
  const officialCount = (report.sources || []).filter((source) => source.sourceType === 'official').length
  const claimCount = sections.reduce((total, [key]) => total + (Array.isArray(report[key]) ? report[key].length : 0), 0)
  return <section className="candidate-research-report" aria-labelledby="research-report-title">
    <div className="research-report-heading">
      <div>
        <span className="eyebrow">SOURCE-LINKED RESEARCH · PAKISTAN</span>
        <h2 id="research-report-title">{report.candidateName}</h2>
        {report.region && <p>Region searched: {report.region}</p>}
      </div>
      <span className={`research-report-status ${extractionFailed ? 'is-warning' : noSources ? 'is-empty' : 'is-success'}`}>
        {extractionFailed ? 'Extraction unavailable' : noSources ? 'No sources found' : 'Source-linked response'}
      </span>
    </div>

    <dl className="research-summary">
      <div><dt>Sources retrieved</dt><dd>{report.sourceCount ?? 0}</dd></div>
      <div><dt>Official sources</dt><dd>{officialCount}</dd></div>
      <div><dt>Source-linked claims</dt><dd>{claimCount}</dd></div>
      <div><dt>Generated</dt><dd>{report.generatedAt ? new Date(report.generatedAt).toLocaleString() : '—'}</dd></div>
    </dl>
    {!noSources && <nav className="research-jump" aria-label="Report sections">{sections.map(([key, title]) => <a key={key} href={`#section-${key}`}>{title} <span>{Array.isArray(report[key]) ? report[key].length : 0}</span></a>)}<a href="#research-sources">Sources</a></nav>}

    {extractionFailed && <div className="research-state research-state-warning" role="status">
      <ShieldCheck size={18}/><div><b>Sources were retrieved, but no claims were generated.</b><p>{report.providerError?.message || 'AI extraction did not complete. Retrieved sources are not verified candidate facts.'}</p></div>
    </div>}
    {noSources && <div className="research-state" role="status"><FileText size={18}/><div><b>No usable sources were found.</b><p>Try another spelling or search without a region.</p></div></div>}

    <div className="research-sections">
      {sections.map(([key, title]) => {
        const value = report[key]
        const claims = Array.isArray(value) ? value : []
        const emptyMessage = extractionFailed ? 'No claims generated because AI extraction did not complete.' : typeof value === 'string' && value.trim() ? value : 'Not found in retrieved sources'
        return <section className="research-section" key={key} id={`section-${key}`}>
          <div className="research-section-heading"><h3>{title}</h3><span>{claims.length ? `${claims.length} source-linked ${claims.length === 1 ? 'item' : 'items'}` : 'No evidence found'}</span></div>
          {key === 'legalHistory' && claims.length > 0 && <p className="research-legal-note"><AlertTriangle size={15}/>Each status reflects what one source reported at its publication date and may be outdated. Cases can be appealed, overturned or dismissed later. Check court records before relying on any legal claim.</p>}
          {claims.length ? <div className="research-claims">{claims.map((claim, index) => <ClaimCard key={`${claim.sourceId || 'claim'}-${index}`} claim={claim} sectionKey={key} sourceType={sourceTypes.get(claim.sourceId)}/>)}</div> : <p className="research-empty-value">{emptyMessage}</p>}
        </section>
      })}
    </div>

    <SourcesList sources={report.sources}/>
    {report.limitations?.length > 0 && <div className="research-limitations"><b>Read with context</b><ul>{report.limitations.map((item) => <li key={item}>{item}</li>)}</ul></div>}
    <p className="research-neutral-note">VoteLens AI does not rank candidates or recommend whom to vote for. AI-extracted claims should be checked against their original sources.</p>
  </section>
}
