# ERPNext v15 integration and hosting

## Run the prototype

Use Node.js 22.12 or newer on a supported LTS release. Node 24 matches the deployment workflow.

```sh
npm ci
npm run dev
npm run build
npm run preview
```

Demo mode seeds three projects and saves edits, BOQs, photo blobs, and other attachments to IndexedDB. The production build precaches the app and demo assets with a service worker. Visit the deployed application once over HTTPS and let the service worker finish installing before taking the device offline. A browser profile or device has its own demo database. Clearing that site's browser data deletes local changes.

## ERPNext DocTypes

| Workflow | ERPNext v15 DocType | Adapter contract |
| --- | --- | --- |
| Store rollout | `Project` | `name` is the ID. `project_name`, `company`, `status`, `expected_end_date`, and `total_purchase_cost` are standard fields. Install the site fields shown below. |
| BOQ | `Site BOQ` with `Site BOQ Item` children | One header per Project. `project` is both the unique Link and the autoname source. Each child has a stable `line_id` and optional `erp_item` Link to `Item`. Item codes from a workbook can be entered before linking the ERP Item. An ERPNext BOM or Quotation can feed the import as an optional transformation. |
| Scope changes | `Site Variation` | `project`, title, reason, requested date, status, and a JSON array of BOQ scope rows. Approved scope totals are shown separately from baseline. |
| Vendors and rate contracts | `Supplier`, purchase `Blanket Order` | Supplier ID and name resolve vendors; submitted Purchasing Blanket Orders supply company, date window, and item rates. |
| Purchase requests | `Material Request`, `Material Request Item` | The BOQ row action creates a draft `Purchase` request for the remaining quantity, due in seven days. Procurement offers a quantity, due date, and warehouse form. Header `site_project` scopes the list and `site_request_key` makes retries idempotent. Child `project` and `site_boq_line_id` link the request to the site and BOQ. Link an existing ERP item and valid UOM first. |
| RFQ and POs | `Request for Quotation`, `Purchase Order`, `Purchase Order Item` | Run RFQ, quote comparison, and PO creation in ERPNext. The app reads POs by standard header `project` and resolves child `site_boq_line_id` when carried forward. Copy that field when mapping a request to a new PO item. Use one project per PO when possible. |
| Receipts and invoices | `Purchase Receipt`, `Purchase Invoice` | The app stores GRN field evidence in the DPR. Receiving and invoicing are executed in ERPNext. Native receipt and invoice items reference their originating PO. The Control Tower uses ERPNext `Project.total_purchase_cost` and submitted PO `base_grand_total`. |
| Survey, DPR, punch list | `Recce Checklist`, `Site DPR`, `Site Snag`, optional `Task` | Each custom document has a Project Link. For a separate ERP schedule item, use the optional `Site Snag.task` Link and `Task.project`. A snag uses normalized plan coordinates, evidence File IDs, and comment entries. |
| Drawing versions | `Site Drawing Revision`, `Version` | Each version points to its own File ID. `audit_trail` is the app's display history. Frappe Track Changes records document edits under the actual ERPNext user. Configure Frappe Workflow and approver roles if status changes need controlled approvals. |
| Photos, plan, drawings | `File` | Store private attachments through `/api/method/upload_file` using the companion handler. Standard `attached_to_doctype=Project` and `attached_to_name` anchor permissions. Download through the authenticated Frappe file endpoint. |

A PO with mixed child projects shows the header project's matching net lines, excluding shared header taxes from that allocation. The portfolio aggregates company-currency figures by the configured site currency. Set `site_currency` to the ERPNext company currency. Demo actual spend uses measured BOQ quantity × actual rate. A DPR updates the latest observed percentage per BOQ line. The displayed quantity uses the larger of that observation and the manually measured baseline quantity.

[Frappe v15 REST API](https://docs.frappe.io/framework/user/en/api/rest) · [ERPNext Material Request](https://docs.frappe.io/erpnext/material-request)

### Exact Frappe field specifications

The executable schema is [integration/frappe/install_schema.py](../integration/frappe/install_schema.py). It creates the DocTypes, fieldnames, labels, field types, links, select options, indexes, and the `Site Rollout User` role. Custom fieldnames in this integration are literal, including `site_code` and `city`. A hand-created `custom_site_code` field has a different API name.

| Record | Exact additions or fields |
| --- | --- |
| `Project` | ``site_code:Data unique``, ``city:Data``, ``carpet_area_sqft:Float``, ``handover_target_date:Date``, ``site_brand:Data``, ``site_manager:Data``, ``site_currency:Link Currency``, ``site_phase:Select``, ``site_health:Select``, ``site_readiness_percent:Percent``, ``floor_plan_file:Link File`` |
| `Site BOQ` | ``project:Link Project unique``, ``items:Table Site BOQ Item`` |
| `Site BOQ Item` | ``line_id:Data``, ``item_code:Data``, ``erp_item:Link Item``, ``trade:Select``, ``description:Small Text``, ``uom:Data``, ``boq_qty:Float``, ``executed_qty:Float``, ``boq_rate:Currency``, ``actual_rate:Currency``, ``has_budget_amount:Check``, ``budget_amount:Currency``, ``vendor:Link Supplier``, ``vendor_name:Data`` |
| `Recce Checklist` | ``project:Link Project``, ``surveyed_on:Date``, ``surveyed_by:Data``, ``checks:JSON`` |
| `Site DPR` | ``project:Link Project``, ``report_date:Date``, ``work_summary:Small Text``, ``weather:Data``, ``blockers:Small Text``, ``labor:JSON``, ``boq_progress:JSON``, ``deliveries:JSON``, ``photos:JSON`` |
| `Site Snag` | ``project:Link Project``, ``title:Data``, ``description:Small Text``, ``trade:Select``, ``contractor:Link Supplier``, ``priority:Select``, ``status:Select``, ``due_date:Date``, ``opened_at:ISO timestamp Data``, ``plan_position:JSON``, ``before_photo:Link File``, ``after_photo:Link File``, ``comment_thread:JSON``, ``task:Link Task`` |
| `Site Variation` | ``project:Link Project``, ``title:Data``, ``reason:Small Text``, ``requested_on:Date``, ``status:Select``, ``scope_lines:JSON`` |
| `Site Drawing Revision` | ``project:Link Project``, ``drawing_code:Data``, ``title:Data``, ``version_label:Data``, ``status:Select``, ``uploaded_at:ISO timestamp Data``, ``drawing_file:Link File``, ``audit_trail:JSON`` |
| `File` | ``site_asset_kind:Select``, ``site_photo_category:Select``, ``site_captured_at:ISO timestamp Data``, ``site_zone:Data``, ``site_mime_type:Data``, ``site_comparison_stage:Select``, ``site_comparison_key:Data`` |
| `Material Request` | ``site_project:Link Project``, ``site_request_key:Data unique`` |
| `Material Request Item`, `Purchase Order Item` | ``site_boq_line_id:Data`` |

All JSON fields use the shapes in [src/types/index.ts](../src/types/index.ts). For example, `boq_progress` is an array of `{"boqLineId":"line-uuid","percent":65}` objects. `plan_position` holds a single `{"x":0.32,"y":0.68,"floorPlanAssetId":"optional-file-id"}` object. Omit `floorPlanAssetId` for a pin on the bundled sample. Photo references are File document names. The `modified` timestamp accompanies edits for optimistic concurrency.

### Install on a Frappe v15 bench

Run inside an existing bench with ERPNext v15 installed. Replace the sample paths and domain. In a fresh `bench new-app` prompt, use `Site Rollout` as the app title.

```sh
cd ~/frappe-bench
bench version
bench new-app site_rollout
cp /path/to/site-rollout/integration/frappe/api.py apps/site_rollout/site_rollout/api.py
cp /path/to/site-rollout/integration/frappe/install_schema.py apps/site_rollout/site_rollout/install_schema.py
bench --site erp.example.com install-app site_rollout
bench --site erp.example.com execute site_rollout.install_schema.install
bench --site erp.example.com migrate
bench --site erp.example.com clear-cache
```

Assign `Site Rollout User` and configure standard roles and User Permissions in ERPNext. Grant each user the required Project, Supplier, File, Material Request, Purchase Order, and Blanket Order operations for their duties. Give file uploaders Project write and File create permission. Check a second account against an inaccessible project in both REST lists and private attachment downloads. Use an ERPNext System User for WebP uploads, or use the app's default JPEG output. Keep `ignore_csrf` disabled and guest uploads disabled. Set the Project DocType attachment limit and the site upload limit to fit expected file volume.

### Direct CORS for a prototype

List each trusted **origin**, including scheme and port, without the GitHub repository path. The `allow_cors` key is supported by Frappe v15. In a container deployment, run the equivalent `bench` command inside the backend service.

```sh
bench --site erp.example.com set-config allow_cors '["https://OWNER.github.io","http://localhost:5173"]' --parse
bench --site erp.example.com clear-cache
```

```sh
curl -i -X OPTIONS 'https://erp.example.com/api/resource/Project' \
  -H 'Origin: https://OWNER.github.io' \
  -H 'Access-Control-Request-Method: GET' \
  -H 'Access-Control-Request-Headers: authorization,x-frappe-csrf-token'
```

The allowed response includes the exact app origin and credentialed CORS headers. For a direct cross-site demo, use a scoped personal prototype token entered in Settings. Tokens expire with the browser session storage lifecycle; revoke test tokens when the demo is over. Session login uses the ERPNext user, password, and OTP where configured. Use the same-origin proxy below for browsers that restrict cross-site cookies. [Frappe site configuration](https://docs.frappe.io/framework/user/en/basics/site_config) · [Bench set-config](https://docs.frappe.io/framework/user/en/bench/reference/set-config)

### Cloudflare Worker for live sessions

The [Worker](../integration/cloudflare/worker.mjs) limits the exposed REST resources and RPC endpoints. It forwards each user's session, keeps the session cookie HttpOnly, preserves Frappe CSRF checks, and prevents cached API responses. There is no shared Frappe API key. Its default configuration rejects browser tokens. Optional Cloudflare Access service credentials authorize the Worker to reach an Access-protected origin and stay in Worker secrets.

1. Deploy the frontend on `rollout.example.com` using a Cloudflare-proxied custom domain. Point `ERP_ORIGIN` to the HTTPS ERPNext origin, such as `https://erp.example.com`. Use a named Tunnel with an Access service-auth policy if the ERP origin is private.
2. Edit `integration/cloudflare/wrangler.toml` with both hosts and the route `rollout.example.com/erpnext/*`. Keep `APP_ORIGIN` set to the frontend origin. The supplied Worker expects `/erpnext` at the host root.
3. From the repository root, deploy the Worker.

```sh
cd integration/cloudflare
npx wrangler login
npx wrangler deploy
```

For an origin protected by Access, add its two secret values interactively and deploy again. Use a service token scoped to that origin.

```sh
npx wrangler secret put CF_ACCESS_CLIENT_ID
npx wrangler secret put CF_ACCESS_CLIENT_SECRET
npx wrangler deploy
```

4. In Settings, choose **Live ERPNext → User session**, set the base URL to `/erpnext`, and sign in. Check project access, create a draft PR, and upload and retrieve a private photo. Apply Cloudflare rate limiting to the login route for an internet-facing deployment. [Cloudflare Worker routes](https://developers.cloudflare.com/workers/configuration/routing/routes/)

## Static hosting at $0

| Host | Build settings and free-tier fit |
| --- | --- |
| GitHub Pages | Public-repository prototype. In **Settings → Pages**, set the source to GitHub Actions. Push `main` or run **Deploy to GitHub Pages** from Actions. The workflow publishes only `dist`. GitHub Pages limits use for commercial SaaS. [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) |
| Cloudflare Pages | Connect the repository, use `npm run build` with output `dist` and Node 24. The Free plan lists 500 builds per month. Add a custom domain for the Worker route in live mode. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) |
| Vercel Hobby | Import the repository with the Vite preset, `npm run build`, and `dist` output. Hobby is for personal, non-commercial projects. [Vercel Hobby](https://vercel.com/docs/plans/hobby) |
| Netlify Free | Set build command `npm run build` and publish directory `dist`. The current credit-based Free plan includes 300 credits per month with a hard cap. [Netlify Free plan](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) |

Use the repository root as the build directory. `base: './'` and hash routing work at a repository subpath and on root hosts without an SPA rewrite. Keep ERPNext and MariaDB on a separate backend.

## Optional shared database prototype

The [Supabase schema](../integration/supabase/schema.sql) defines workspace membership, Projects, trade BOQs, field records, procurement, and attachment metadata. It creates a private `site-rollout-assets` bucket for project photos, drawings, and original BOQ workbooks. Members use Supabase Auth. Clients use the publishable key and RLS; server administrators provision membership. Store object keys as `workspace-uuid/project-uuid/asset-uuid.ext`. An adapter can request signed URLs and use the revision columns for compare-and-swap writes. Wrap BOQ header and item edits in one database function or transaction when implementing that adapter.

Run the SQL once on a fresh Supabase project, create a workspace and membership rows through the trusted SQL editor, then bind a third `StorageAdapter` implementation. The app's Settings currently offers IndexedDB and ERPNext. Supabase lists 500 MB of database size and 1 GB of file storage on Free. [Supabase Free pricing](https://supabase.com/pricing) · [Storage pricing](https://supabase.com/docs/guides/storage/pricing)

## ERPNext backend choices

The prices and entitlements below were checked on 10 December 2026.

| Backend | Typical baseline | Deployment fit |
| --- | --- | --- |
| Existing local computer + Cloudflare Tunnel | $0 additional infrastructure for a demo | Run MariaDB, Redis, workers, scheduler, and ERPNext in `frappe_docker`. Use a v15 custom image with `site_rollout` included. A named tunnel and an Access policy support repeat demos. [Frappe Docker](https://github.com/frappe/frappe_docker) · [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) |
| Oracle Cloud Always Free Ampere | $0 within entitlement and available capacity | `VM.Standard.A1.Flex`, Ubuntu ARM64. Always Free-only tenancies receive 1,500 OCPU-hours and 9,000 GB-hours monthly, roughly 2 OCPUs and 12 GB of RAM continuously. Check the tenancy Console for eligibility, regional stock, and storage limits. [Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) |
| Hetzner or DigitalOcean | Hetzner CX23 from €5.49 or $6.49/month in Germany and Finland, before VAT and IPv4 fees | DigitalOcean's $4 and $6 plans provide 512 MiB and 1 GiB respectively, and its listed 4 GiB Basic plan is $24. Choose RAM and storage for the full stack and confirm the price in your region. [Hetzner CX23 pricing](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/) · [Droplet pricing](https://www.digitalocean.com/pricing/droplets) |
| Frappe Cloud | Shared sites from $10/month; custom-app private bench sites from $25/month | The supplied API is a custom app. Use a private bench for this integration and select ERPNext v15. [Site pricing](https://frappe.io/cloud/pricing) · [Private bench pricing](https://docs.frappe.io/cloud/benches) |

### Local Docker and Tunnel

Follow the official [custom image and deployment guide](https://frappe.github.io/frappe_docker/) and use the `version-15` branches for both Frappe and ERPNext. Add your `site_rollout` app repository alongside ERPNext in the custom image app list, use the same built image for frontend, backend, and workers, and complete site creation before running the schema installer. The upstream `pwd.yml` is a disposable ERPNext-only evaluation stack with demonstration credentials.

Bind the local Frappe frontend to loopback port 8080 for tunnelling. For a brief synthetic-data API demo only, a temporary tunnel provides an HTTPS URL.

```sh
cloudflared tunnel --url http://127.0.0.1:8080
```

Set the printed URL in the app's direct CORS token workflow and add the frontend origin using `allow_cors`. Set the Frappe site's routing host appropriately in your reverse proxy. A named tunnel is the stable option. Route its public hostname to `http://127.0.0.1:8080`, set the origin Host header to the Frappe site hostname if required, apply an Access policy, and use the Worker service token for the protected origin. Keep ERPNext test passwords and credentials separate from production accounts.

### OCI A1 deployment checklist

- Choose an ARM64 Ubuntu image in your tenancy home region. Confirm the Always Free label and review the cost estimate. Confirm the pinned ERPNext image and every Compose dependency report `linux/arm64`. Use `docker buildx imagetools inspect IMAGE:TAG` and build the v15 custom image with `--platform linux/arm64`.
- For a directly served origin, put the VM in a public subnet with an Internet Gateway and public IP. Add VCN subnet or NSG ingress for TCP 80 and 443. Allow SSH only from your operator IP. Keep MariaDB and Redis on private Compose networks. For a Tunnel-only origin, bind the frontend to loopback and use outbound Tunnel connections.
- For direct ingress, add host rules after confirming SSH access and use a TLS reverse proxy. Publish only reverse-proxy ports from Docker.

```sh
sudo ufw allow from YOUR_PUBLIC_IP to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

- Check `free -h` and `swapon --show` before building. If the VM needs a small swapfile for bursts, check disk space, create a dedicated 2 GB file, and persist the mount. Swap supplements RAM and uses boot volume capacity.

```sh
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
grep -q '^/swapfile ' /etc/fstab || printf '/swapfile none swap sw 0 0\n' | sudo tee -a /etc/fstab
```

- Store scheduled backups of the database, public and private files outside the VM and test restores. OCI may reclaim idle Always Free instances. [OCI Compute limits and idle reclaim](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
