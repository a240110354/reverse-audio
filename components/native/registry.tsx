import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import BackmaskingPage from "./BackmaskingPage";
import HowToReverseAudioPage from "./HowToReverseAudioPage";
import ReverseAudioChallengePage from "./ReverseAudioChallengePage";
import AudioInvertOnlinePage from "./AudioInvertOnlinePage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/backmasking/": BackmaskingPage,
  "/how-to-reverse-audio/": HowToReverseAudioPage,
  "/reverse-audio-challenge/": ReverseAudioChallengePage,
  "/audio-invert-online/": AudioInvertOnlinePage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
};

