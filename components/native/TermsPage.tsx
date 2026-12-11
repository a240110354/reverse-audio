// Terms of use: the approved legal copy, in the shared document shape.

import type { NativeRouteProps } from "./registry";
import { LegalDoc } from "../site/LegalDoc";

export default function TermsPage({ content, config }: NativeRouteProps) {
  return <LegalDoc content={content} config={config} currentPath="/terms/" />;
}
