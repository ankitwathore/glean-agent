// Registry of connectors the search UI can list and toggle. Only
// `implemented` connectors are backed by real (mock) documents in
// retriever.ts — the rest are shown so the settings screen reads like a
// real connector directory, but can't be turned on yet in this submission.
//
// Deliberately no third-party logos here: each connector gets a small
// abstract initial badge (see pages/connectors.tsx), not a reproduction of
// its real trademarked icon.

export type ConnectorId =
  | "google_drive"
  | "slack"
  | "confluence"
  | "jira"
  | "notion"
  | "github"
  | "salesforce"
  | "zendesk"
  | "sharepoint"
  | "linear";

export interface ConnectorInfo {
  id: ConnectorId;
  name: string;
  description: string;
  category: "Docs & files" | "Messaging" | "Wiki" | "Issue tracking" | "CRM & support";
  implemented: boolean;
  /** Badge accent color, only meaningful for implemented connectors. */
  color: string;
}

export const CONNECTORS: ConnectorInfo[] = [
  {
    id: "google_drive",
    name: "Google Drive",
    description: "Docs, sheets, and slides shared with you or your groups.",
    category: "Docs & files",
    implemented: true,
    color: "#3B82F6",
  },
  {
    id: "slack",
    name: "Slack",
    description: "Messages and threads from channels you're a member of.",
    category: "Messaging",
    implemented: true,
    color: "#0D9488",
  },
  {
    id: "confluence",
    name: "Confluence",
    description: "Team wikis and process documentation.",
    category: "Wiki",
    implemented: false,
    color: "",
  },
  {
    id: "notion",
    name: "Notion",
    description: "Docs, wikis, and team knowledge bases.",
    category: "Wiki",
    implemented: false,
    color: "",
  },
  {
    id: "jira",
    name: "Jira",
    description: "Issues, epics, and sprint tracking.",
    category: "Issue tracking",
    implemented: false,
    color: "",
  },
  {
    id: "linear",
    name: "Linear",
    description: "Product issues and roadmap tracking.",
    category: "Issue tracking",
    implemented: false,
    color: "",
  },
  {
    id: "github",
    name: "GitHub",
    description: "Code, issues, and pull request discussion.",
    category: "Issue tracking",
    implemented: false,
    color: "",
  },
  {
    id: "salesforce",
    name: "Salesforce",
    description: "CRM records, opportunities, and account notes.",
    category: "CRM & support",
    implemented: false,
    color: "",
  },
  {
    id: "zendesk",
    name: "Zendesk",
    description: "Support tickets and customer conversations.",
    category: "CRM & support",
    implemented: false,
    color: "",
  },
  {
    id: "sharepoint",
    name: "SharePoint",
    description: "Documents and team sites.",
    category: "Docs & files",
    implemented: false,
    color: "",
  },
];

export const IMPLEMENTED_CONNECTOR_IDS: ConnectorId[] = CONNECTORS.filter((c) => c.implemented).map(
  (c) => c.id
);

export function isConnectorId(value: string): value is ConnectorId {
  return CONNECTORS.some((c) => c.id === value);
}
