export type ProviderOrganization = {
  id: string;
  name: string;
};

export type SummaryStatus = "not_started" | "draft" | "sent";

export type ProviderVisit = {
  id: string;
  patientName: string;
  visitDate: string;
  title: string;
  summaryStatus: SummaryStatus;
};

export type ProviderVisitList = {
  visits: ProviderVisit[];
  hasMore: boolean;
};

export type ProviderVisitDetail = ProviderVisit & {
  organizationId: string;
  dateOfBirth: string;
  sources: {
    id: string;
    type: string;
    text: string;
  }[];
  summary: {
    content: string;
    generatedAt: string;
    sentAt: string | null;
  } | null;
};
