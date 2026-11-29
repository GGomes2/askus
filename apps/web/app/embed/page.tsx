import { apiRequestSchemas } from "@askwell/shared";
import { EmbedPanel } from "./panel";
import { parseParentOrigin } from "./protocol";

type Query = Record<string, string | string[] | undefined>;

export default async function EmbedPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { key, parentOrigin } = await searchParams;
  const request = apiRequestSchemas["GET /api/widget/config"].safeParse({ query: { key } });

  return (
    <EmbedPanel
      publicKey={request.success ? request.data.query.key : null}
      parentOrigin={parseParentOrigin(parentOrigin)}
    />
  );
}
