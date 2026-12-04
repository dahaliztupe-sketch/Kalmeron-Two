# Integrations: what is live, what is planned

Two separate lists, on purpose.

**Live** means a module exists in `src/lib/integrations/` and a page may say
"متكامل مع". That list is `CONNECTORS` in `src/lib/integrations/catalog.ts`, and
`test/connector-catalog.test.ts` fails if an entry points at a module that is not
on disk.

**Planned** means a vendor runs an MCP server we could use, and nothing more.
That list is `MCP_CANDIDATES` in the same file, every entry `planned`, and no page
is allowed to draw from it. The repo has no MCP client in the agent runtime yet,
which is the single reason nothing below is live.

## Planned: vendor-run MCP servers

Checked on 2026-12-04 against each vendor's own documentation.

| Agent | Tool | How it connects | Cost | Status |
| --- | --- | --- | --- | --- |
| `cfo_agent` | Stripe MCP | remote HTTP, `mcp.stripe.com`, OAuth or API key | free with a Stripe account | planned |
| `sales_coach` | HubSpot MCP | remote HTTP, OAuth | free tier | planned |
| `cto_agent` | GitHub MCP | remote HTTP or local stdio, PAT or GitHub App | free | planned |
| `cto_agent` | Sentry MCP | remote HTTP, `mcp.sentry.dev`, OAuth | free tier | planned |
| `operations_manager` | Linear MCP | remote HTTP, `mcp.linear.app`, OAuth or API key | free tier | planned |
| `plan_builder` | Notion MCP | remote HTTP, OAuth | free tier | planned |
| `brand_builder` | Figma MCP | remote HTTP; writing outside drafts needs a Full seat | paid for writes | planned |

Sources, one per row:

- Stripe — https://docs.stripe.com/mcp
- HubSpot — https://developers.hubspot.com/mcp
- GitHub — https://github.com/github/github-mcp-server
- Sentry — https://docs.sentry.io/product/sentry-mcp/
- Linear — https://linear.app/docs/mcp
- Notion — https://developers.notion.com/docs/mcp
- Figma — https://developers.figma.com/docs/figma-mcp-server/

## What it takes to move a row to live

1. An MCP client in the agent runtime (this is the blocker for all seven).
2. Per-agent allow-list: the agent may call only the tools listed for it, the
   same way `allowedTools` already restricts the registry entries.
3. A credential the founder supplies through the vault, never in a config file.
4. A test that fails when an agent claims a tool its allow-list does not carry.

## Deliberately not on the list

- Anything with no vendor-run server, only a community one: we would be vouching
  for someone else's uptime.
- Anything whose free tier needs a card on file before it answers.
- Tools that only make sense with data we do not hold, such as payroll or
  banking rails: the promise would outrun what the product can see.

## The MCP client

`src/lib/mcp/client.ts` speaks Streamable HTTP + JSON-RPC 2.0: `initialize`,
`tools/list`, `tools/call`, one POST per call, session id carried forward.
`src/lib/mcp/servers.ts` decides which agent may open which server and reads the
token from an environment variable, never from a literal.

Wired today: **GitHub** (`https://api.githubcopilot.com/mcp/`, token env
`GITHUB_MCP_TOKEN`, agent `cto_agent`). Verified against the live server on
2026-12-04: `initialize` returned `github-mcp-server` with a session id and
`tools/list` returned 46 tools.

Still `planned` in the catalog until `GITHUB_MCP_TOKEN` exists in the
deployment, because "the client can talk to it" and "the product can use it"
are different claims. The other six servers have no client yet, and adding one
means adding it to `MCP_SERVERS` with its own agent scope and its own test.
