$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = 'C:\Users\marug\AWS_Professor_Scheduler_Project'
$outDir = Join-Path $root 'output\documents'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$outFile = Join-Path $outDir 'AWS_Professor_Scheduler_Project_Plan.docx'
$script:body = [System.Text.StringBuilder]::new()
function Escape-Xml([string]$text) { [System.Security.SecurityElement]::Escape($text) }
function Para([string]$text, [string]$style = 'Normal') {
    $escaped = Escape-Xml $text
    [void]$script:body.Append("<w:p><w:pPr><w:pStyle w:val=`"$style`"/></w:pPr><w:r><w:t xml:space=`"preserve`">$escaped</w:t></w:r></w:p>")
}
function Bullet([string]$text) {
    $escaped = Escape-Xml $text
    [void]$script:body.Append("<w:p><w:pPr><w:pStyle w:val=`"ListBullet`"/><w:numPr><w:ilvl w:val=`"0`"/><w:numId w:val=`"1`"/></w:numPr></w:pPr><w:r><w:t>$escaped</w:t></w:r></w:p>")
}
function New-Page { [void]$script:body.Append('<w:p><w:r><w:br w:type="page"/></w:r></w:p>') }
function Table($headers, $rows, $widths) {
    [void]$script:body.Append('<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblInd w:w="120" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>')
    foreach ($edge in @('top','left','bottom','right','insideH','insideV')) { [void]$script:body.Append("<w:$edge w:val=`"single`" w:sz=`"4`" w:color=`"CCD2D8`"/>") }
    [void]$script:body.Append('</w:tblBorders><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>')
    foreach ($width in $widths) { [void]$script:body.Append("<w:gridCol w:w=`"$width`"/>") }
    [void]$script:body.Append('</w:tblGrid>')
    $allRows = @(@{cells=$headers; header=$true})
    foreach ($row in $rows) { $allRows += @{cells=$row; header=$false} }
    foreach ($row in $allRows) {
        [void]$script:body.Append('<w:tr><w:trPr><w:cantSplit/>')
        if ($row.header) { [void]$script:body.Append('<w:tblHeader/>') }
        [void]$script:body.Append('</w:trPr>')
        for ($i=0; $i -lt $widths.Count; $i++) {
            $width=$widths[$i]; $text=Escape-Xml $row.cells[$i]
            [void]$script:body.Append("<w:tc><w:tcPr><w:tcW w:w=`"$width`" w:type=`"dxa`"/><w:vAlign w:val=`"top`"/>")
            if ($row.header) { [void]$script:body.Append('<w:shd w:fill="F2F4F7"/>') }
            $style=if ($row.header) {'TableHeader'} else {'TableText'}
            [void]$script:body.Append("</w:tcPr><w:p><w:pPr><w:pStyle w:val=`"$style`"/></w:pPr><w:r><w:t>$text</w:t></w:r></w:p></w:tc>")
        }
        [void]$script:body.Append('</w:tr>')
    }
    [void]$script:body.Append('</w:tbl>')
}

Para 'AWS Professor Scheduler' 'Title'
Para '12-Week POC and Team Plan' 'Subtitle'
Para 'Team discussion document | October 14, 2026' 'Small'
Para '1. Project goal and scope' 'Heading1'
Para 'Build an interactive HTML prototype, then an AWS application where professors submit teaching preferences and a department scheduler reviews and approves recommended assignments. The goal is to reduce the effort required to decide who teaches each course section.'
Para 'Agreed project parameters' 'Heading2'
Table @('Item','Planning baseline') @(
    @('Team','6-7 people, including the project lead as a contributor'),
    @('Timeline','12 weeks; approximately 5-7 hours per person per week'),
    @('Initial audience','Project team and prospective university stakeholders'),
    @('Data','Synthetic data: one fictional department, one semester, about 25 professors and 60 sections'),
    @('Scheduling boundary','Assign professors to sections with existing meeting times'),
    @('AWS budget','Target $50/month, excluding domain registration; validate before provisioning'),
    @('Technology','HTML, CSS, JavaScript, and TypeScript'),
    @('University integration','Later phase after stakeholder review and access arrangements')
) @(2400,6960)
Para 'What the POC includes' 'Heading2'
Para 'Faculty preferences, course browsing, explainable recommendations, scheduler approvals, assignment history, and CSV export. The application will use Amplify, Route 53, CloudFront, API Gateway, Lambda, and RDS, with supporting services for authentication and operations.'
Para 'Outside this version' 'Heading2'
Para 'Room allocation, selecting meeting times, student registration, automatic generation of an entire department schedule, and live University of Kentucky system integration.'

New-Page
Para '2. User experience and HTML prototype' 'Heading1'
Para 'Professor experience' 'Heading2'
Bullet 'Browse courses and sections; rank preferred courses and specify preferred days and time windows.'
Bullet 'Enter hard availability separately from preferences; save and submit preferences.'
Bullet 'View eligible sections, explanations of matches, and approved teaching assignments.'
Para 'The scheduler maintains faculty qualifications and maximum teaching loads.'
Para 'Scheduler experience' 'Heading2'
Bullet 'Monitor preference submissions and unassigned sections; maintain qualifications, teaching limits, and section data.'
Bullet 'Review ranked eligible professors, approve assignments, or select another eligible candidate.'
Bullet 'Remove assignments with a recorded reason; review history and export approved assignments as CSV.'
Para 'Approvals apply to individual assignments. A recommendation does not reserve a section.'
Para 'Interactive local prototype' 'Heading2'
Para 'Create an HTML/CSS/JavaScript application with demo faculty/scheduler role switching, professor and scheduler dashboards, a preference form, a section browser, recommendation review, a weekly schedule with a list alternative, approval history, and CSV export.'
Para 'Use browser-local persistence and a Reset demo control. Apply a restrained blue-and-white academic design, responsive layouts, keyboard-accessible forms, and a visible "Prototype - synthetic data" label. Include loading, empty, validation, conflict, and failure states.'
Para 'The complete preference-to-approval journey must be demonstrated and reviewed by the end of week 3, before AWS implementation begins. Demo role switching simulates identity; real authentication replaces it in the hosted POC.'

New-Page
Para '3. Matching rules and shared contracts' 'Heading1'
Para 'Eligibility and ranking' 'Heading2'
Para 'Use a deterministic rules engine; machine learning is not required. A professor is eligible only when qualified for the course, available for every meeting, free of overlaps with approved assignments, and within the remaining teaching capacity measured in credit hours. The section must be unassigned.'
Para 'Rank eligible candidates in this order: course preference rank (unranked courses last); fewest meetings outside preferred days and time windows; lowest proportion of teaching capacity already assigned; stable faculty identifier as the final tie-breaker.'
Para 'Explain each recommendation and show "no eligible match" when appropriate. Recheck eligibility during approval. The scheduler may select a lower-ranked eligible candidate with a reason, but cannot bypass hard constraints. Preference changes that invalidate an approved assignment require removing that assignment first.'
Para 'Contracts established before parallel implementation' 'Heading2'
Bullet 'Core records: faculty, qualifications, terms, courses, sections and meetings, preferences, assignments, and audit events.'
Bullet 'API capabilities: current user, section browsing, preference save/submit, faculty administration, recommendations, assignment approval/removal, and export.'
Bullet 'Authorization: faculty access their own preferences and assignments; schedulers manage the department. Enforce permissions on the server.'
Bullet 'Concurrency: approval atomically rechecks constraints and writes the assignment and audit event. Competing approvals return a conflict rather than double-booking.'
Bullet 'Time: recurring meetings use America/New_York; audit timestamps use UTC.'
Para 'Maintain an OpenAPI contract and shared TypeScript domain types. Compile a shared matching module for both the mock and Lambda. Use a frontend data-access adapter to replace browser-local data with API calls without redesigning the screens.'
Para 'Use versioned SQL migrations and a repeatable synthetic-data seed. Keep credentials and real university data outside the repository.'

New-Page
Para '4. AWS architecture and operating budget' 'Heading1'
Table @('Service','Responsibility') @(
    @('Amplify Hosting','Build and host the frontend from the team repository'),
    @('CloudFront','Deliver and cache frontend assets through Amplify managed hosting'),
    @('Route 53','Manage DNS for a project-owned demo domain'),
    @('API Gateway HTTP API','Expose authenticated application endpoints'),
    @('Lambda','Validate requests, enforce permissions, calculate recommendations, and manage assignments'),
    @('RDS for PostgreSQL','Store faculty, sections, preferences, assignments, and audit history')
) @(2550,6810)
Para 'Request flow' 'Heading2'
Para 'Browser > Amplify/CloudFront frontend > API Gateway > Lambda > private RDS. Route 53 resolves the frontend domain. Cognito authenticates users; API requests are checked for authorization.'
Para 'Amplify already uses CloudFront for hosted applications. Use that managed integration rather than adding a second frontend distribution.'
Para 'Supporting services and deployment' 'Heading2'
Para 'Use Cognito demo accounts with faculty and scheduler roles and authorization-code login with PKCE; IAM for individual team access and application permissions; Secrets Manager for database credentials; CloudWatch for logs, errors, latency, and alarms; AWS Budgets for spending alerts; and AWS CDK with TypeScript for repeatable infrastructure.'
Para 'Deploy one shared demo environment in us-east-1 with a small Single-AZ PostgreSQL instance, encrypted storage, TLS, and private database access. Start with direct Lambda database connections, a small connection pool, and bounded concurrency. Reassess RDS Proxy before a university pilot.'
Para 'Use isolated application subnets and a Secrets Manager interface endpoint, avoiding a NAT gateway in this POC. Include storage, endpoints, logs, hosting, DNS, and secrets in the pre-deployment cost estimate.'
Para 'Cost controls' 'Heading2'
Para 'Target $50/month excluding domain registration, with alerts at $25, $40, and $50. Alerts notify; they do not enforce a spending cap. Develop locally, use one shared AWS environment, review spending weekly, and explicitly tear down resources after the project.'

New-Page
Para '5. Team ownership and working agreement' 'Heading1'
Para 'Assign each person an outcome they own, with a reviewer from another workstream. Member numbers are placeholders until the project lead assigns names.'
Table @('Owner','Primary deliverables') @(
    @('1. Project lead and integration','Architecture, scope, backlog, API contract, frontend data adapter, integration reviews, and stakeholder demo'),
    @('2. Frontend','HTML prototype, professor and scheduler screens, responsive forms, schedule views, and API-connected frontend'),
    @('3. API and identity','Cognito integration, Lambda handlers, request validation, and server-side role enforcement'),
    @('4. Matching','Shared eligibility/ranking module, recommendation explanations, conflict cases, and matching tests'),
    @('5. Database','PostgreSQL schema, migrations, synthetic seeds, approval transactions, and export queries'),
    @('6. AWS infrastructure','CDK, hosting, DNS, private database connectivity, monitoring, deployment, and cost tracking'),
    @('7. Quality and release','Browser tests, accessibility review, CI checks, demo script, acceptance testing, and release checklist')
) @(3000,6360)
Para 'Six-person fallback' 'Heading2'
Para 'Remove the dedicated quality/release role. Each owner supplies component tests; the project lead owns end-to-end acceptance and the demo script; the infrastructure owner owns CI and release checks.'
Para 'Working agreement' 'Heading2'
Bullet 'Every task has one owner, clear acceptance criteria, and a reviewer from another workstream.'
Bullet 'Merge changes through reviewed pull requests with passing checks. Maintain a runnable application at every milestone.'
Bullet 'Hold a weekly integration demo and a short midweek blocker check. Use the overview document''s tentative biweekly meeting as a stakeholder update once confirmed.'
Bullet 'Freeze new features after week 9 so the final weeks focus on validation, usability, and handoff.'

New-Page
Para '6. Twelve-week delivery schedule' 'Heading1'
Table @('Weeks','Milestone','Exit criteria') @(
    @('1','Requirements and team setup','Agree sample data, matching rules, permissions, screen flow, backlog, contracts, and ownership. Confirm AWS account capabilities.'),
    @('2-3','Interactive HTML prototype','Demonstrate the complete local preference-to-approval journey. Team accepts screens and rules.'),
    @('4-5','AWS foundation','Deploy hosting, authentication, API skeleton, private RDS, migrations, and seed data. Validate the budget estimate before provisioning.'),
    @('6-7','Connected faculty experience','Login, browse sections, save preferences, and reload persisted data through AWS.'),
    @('8-9','Recommendations and approvals','Matching, transactional approval, conflict prevention, history, and export work together.'),
    @('10-11','Validation and repair','Pass acceptance tests, resolve usability issues, and verify deployment and recovery procedures.'),
    @('12','Demonstration and handoff','Deliver the working demo, architecture documentation, ownership guide, cost report, teardown instructions, and university integration brief.')
) @(850,2200,6310)
Para 'Integration gates' 'Heading2'
Para 'The prototype review is the gate before AWS implementation. Shared data and API contracts are the gate before parallel feature development. Successful end-to-end approval and conflict prevention are the gate before final demonstration.'
Para 'Final deliverables' 'Heading2'
Bullet 'Source repository, interactive local HTML prototype, and hosted AWS POC.'
Bullet 'Team task board, architecture diagram, API contract, and test results.'
Bullet 'Operating guide, cost report, repeatable seed/demo instructions, and teardown instructions.'
Bullet 'University integration discovery brief for a later pilot.'

New-Page
Para '7. Acceptance criteria and university handoff' 'Heading1'
Para 'The POC is complete when:' 'Heading2'
Bullet 'A professor submits preferences, the scheduler approves an eligible recommendation, and the professor sees the persisted assignment after signing in again.'
Bullet 'Ranking is deterministic, explanations match the rules, and the local prototype and AWS application return matching results for the same fixtures.'
Bullet 'Unqualified, unavailable, overlapping, and overloaded candidates cannot be approved; concurrent approvals cannot double-book a professor or section.'
Bullet 'Faculty cannot read another professor''s private preferences or invoke scheduler operations.'
Bullet 'Invalid input, expired sessions, empty results, API failures, and stale approvals produce useful messages.'
Bullet 'Core flows work at desktop and mobile widths and with keyboard navigation.'
Bullet 'The dataset supports a repeatable demonstration. Recommendation requests target completion within three seconds under normal demo load.'
Bullet 'Infrastructure can be recreated from CDK, migrations and seeds are repeatable, and cleanup instructions identify resources that continue accruing costs.'
Para 'University of Kentucky pilot: later phase' 'Heading2'
Para 'Prepare a discovery brief identifying the sponsoring department, actual scheduling rules, approved data sources, identity-provider access, integration interfaces, accessibility expectations, and operational ownership. Live university deployment begins after these inputs are established. The 12-week deliverable remains a standalone POC using synthetic data.'
Para 'Planning references' 'Heading2'
Para 'Source overview: AWS Professor Scheduler Project Overview.pdf, supplied by the project lead. Scope and priorities reflect the project planning discussion.' 'Small'
Para 'AWS Amplify Hosting - caching: https://docs.aws.amazon.com/amplify/latest/userguide/caching.html' 'Small'
Para 'AWS Lambda with RDS: https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html' 'Small'

$styles = @'
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:color w:val="222222"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="120" w:line="264" w:lineRule="auto"/><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="120" w:line="264" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:color w:val="222222"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="44"/><w:color w:val="1F4D78"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="120"/></w:pPr><w:rPr><w:sz w:val="28"/><w:color w:val="555555"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="320" w:after="160"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/><w:color w:val="2E74B5"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="2E74B5"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="160" w:line="280" w:lineRule="auto"/><w:ind w:left="720" w:hanging="360"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="40" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="21"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TableHeader"><w:name w:val="Table Header"/><w:basedOn w:val="TableText"/><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Small"><w:name w:val="Small"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="80" w:after="80" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="18"/><w:color w:val="555555"/></w:rPr></w:style>
</w:styles>
'@
$numbering = '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="&#8226;"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="720"/></w:tabs><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>'
$sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>'
$document = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' + $script:body.ToString() + $sect + '</w:body></w:document>'
$types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
foreach ($part in @(@('document','document.main'),@('styles','styles'),@('numbering','numbering'),@('header1','header'),@('footer1','footer'))) { $types += '<Override PartName="/word/' + $part[0] + '.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.' + $part[1] + '+xml"/>' }
$types += '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'
$rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
foreach ($rel in @(@('rIdStyles','styles','styles.xml'),@('rIdNumbering','numbering','numbering.xml'),@('rIdHeader','header','header1.xml'),@('rIdFooter','footer','footer1.xml'))) { $rels += '<Relationship Id="' + $rel[0] + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + $rel[1] + '" Target="' + $rel[2] + '"/>' }
$rels += '</Relationships>'
$parts = @{
 '[Content_Types].xml'=$types
 '_rels/.rels'='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'
 'word/document.xml'=$document
 'word/styles.xml'=$styles
 'word/numbering.xml'=$numbering
 'word/_rels/document.xml.rels'=$rels
 'word/header1.xml'='<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pStyle w:val="Small"/></w:pPr><w:r><w:t>AWS Professor Scheduler | Project Plan</w:t></w:r></w:p></w:hdr>'
 'word/footer1.xml'='<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pStyle w:val="Small"/><w:jc w:val="right"/></w:pPr><w:r><w:t xml:space="preserve">Page </w:t></w:r><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>'
 'docProps/core.xml'='<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>AWS Professor Scheduler - 12-Week POC and Team Plan</dc:title><dc:creator>Project Team</dc:creator><dc:description>Team responsibilities, prototype scope, AWS architecture, milestones, and acceptance criteria.</dc:description></cp:coreProperties>'
}
$fileStream=[System.IO.File]::Open($outFile,[System.IO.FileMode]::Create)
$zip=[System.IO.Compression.ZipArchive]::new($fileStream,[System.IO.Compression.ZipArchiveMode]::Create)
try {
 foreach ($part in $parts.GetEnumerator()) {
  [xml]$validated=$part.Value
  $entry=$zip.CreateEntry($part.Key)
  $writer=[System.IO.StreamWriter]::new($entry.Open(),[System.Text.UTF8Encoding]::new($false))
  $writer.Write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + $part.Value)
  $writer.Dispose()
 }
} finally { $zip.Dispose(); $fileStream.Dispose() }
Write-Output $outFile
Write-Output ('XML parts validated: ' + $parts.Count)
