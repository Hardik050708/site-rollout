import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import guide from '../../docs/ERPNEXT_AND_HOSTING.md?raw';
import guideUrl from '../../docs/ERPNEXT_AND_HOSTING.md?url';
import schemaUrl from '../../integration/frappe/install_schema.py?url';
import proxyUrl from '../../integration/cloudflare/worker.mjs?url';
import { Download } from 'lucide-react';
import { PageHeader, Panel } from '../components/ui';

export default function Docs() {
  return <div className="stack page-stack">
    <PageHeader title="ERPNext & Hosting" description="Deploy the static frontend, set up Frappe v15, and connect a live workspace."
      actions={<a className="btn btn-primary" href={guideUrl} download="ERPNEXT_AND_HOSTING.md"><Download size={16} />Download guide</a>} />
    <Panel title="Integration files"><div className="panel-pad action-row">
      <a className="btn btn-secondary" href={schemaUrl} download="install_schema.py"><Download size={16} />Frappe schema installer</a>
      <a className="btn btn-secondary" href={proxyUrl} download="worker.mjs"><Download size={16} />Cloudflare Worker source</a>
    </div></Panel>
    <article className="panel panel-pad markdown"><Markdown remarkPlugins={[remarkGfm]} components={{
      table: ({ children }) => <div className="table-wrap"><table>{children}</table></div>,
      a: ({ href, children }) => href?.startsWith('http') ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <code>{children}</code>,
    }}>{guide}</Markdown></article>
  </div>;
}
