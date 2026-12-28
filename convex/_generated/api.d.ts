/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ai from "../ai.js";
import type * as alerts from "../alerts.js";
import type * as api_auth from "../api/auth.js";
import type * as api_fns from "../api/fns.js";
import type * as api_http from "../api/http.js";
import type * as api_openapi from "../api/openapi.js";
import type * as api_rate from "../api/rate.js";
import type * as api_reference from "../api/reference.js";
import type * as api_router from "../api/router.js";
import type * as approvals from "../approvals.js";
import type * as auth from "../auth.js";
import type * as automationChat from "../automationChat.js";
import type * as automationChatWorker from "../automationChatWorker.js";
import type * as automationEdits from "../automationEdits.js";
import type * as automations from "../automations.js";
import type * as benchmark from "../benchmark.js";
import type * as billing from "../billing.js";
import type * as buffer from "../buffer.js";
import type * as cardThemes from "../cardThemes.js";
import type * as cards from "../cards.js";
import type * as crons from "../crons.js";
import type * as e2e from "../e2e.js";
import type * as email from "../email.js";
import type * as evals_setupAnswers from "../evals/setupAnswers.js";
import type * as feedback from "../feedback.js";
import type * as funnel from "../funnel.js";
import type * as hooks from "../hooks.js";
import type * as http from "../http.js";
import type * as lib_ai_chat from "../lib/ai/chat.js";
import type * as lib_ai_client from "../lib/ai/client.js";
import type * as lib_ai_generate from "../lib/ai/generate.js";
import type * as lib_ai_pricing from "../lib/ai/pricing.js";
import type * as lib_ai_research from "../lib/ai/research.js";
import type * as lib_ai_setup from "../lib/ai/setup.js";
import type * as lib_ai_testStream from "../lib/ai/testStream.js";
import type * as lib_ai_themes from "../lib/ai/themes.js";
import type * as lib_ai_write from "../lib/ai/write.js";
import type * as lib_allowlist from "../lib/allowlist.js";
import type * as lib_analytics from "../lib/analytics.js";
import type * as lib_apiToken from "../lib/apiToken.js";
import type * as lib_budget from "../lib/budget.js";
import type * as lib_buffer from "../lib/buffer.js";
import type * as lib_card from "../lib/card.js";
import type * as lib_cardDesign from "../lib/cardDesign.js";
import type * as lib_cardFonts from "../lib/cardFonts.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_dedupe from "../lib/dedupe.js";
import type * as lib_draftName from "../lib/draftName.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_hookPayload from "../lib/hookPayload.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_owner from "../lib/owner.js";
import type * as lib_plan from "../lib/plan.js";
import type * as lib_playbook from "../lib/playbook.js";
import type * as lib_runLog from "../lib/runLog.js";
import type * as lib_schedule from "../lib/schedule.js";
import type * as lib_serverEvents from "../lib/serverEvents.js";
import type * as lib_sourceHistory from "../lib/sourceHistory.js";
import type * as lib_standardWebhooks from "../lib/standardWebhooks.js";
import type * as lib_templates from "../lib/templates.js";
import type * as owner from "../owner.js";
import type * as playbooks from "../playbooks.js";
import type * as productUpdates from "../productUpdates.js";
import type * as push from "../push.js";
import type * as pushSend from "../pushSend.js";
import type * as referrals from "../referrals.js";
import type * as runs from "../runs.js";
import type * as status from "../status.js";
import type * as tokens from "../tokens.js";
import type * as users from "../users.js";
import type * as views from "../views.js";
import type * as webhooks from "../webhooks.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  ai: typeof ai;
  alerts: typeof alerts;
  "api/auth": typeof api_auth;
  "api/fns": typeof api_fns;
  "api/http": typeof api_http;
  "api/openapi": typeof api_openapi;
  "api/rate": typeof api_rate;
  "api/reference": typeof api_reference;
  "api/router": typeof api_router;
  approvals: typeof approvals;
  auth: typeof auth;
  automationChat: typeof automationChat;
  automationChatWorker: typeof automationChatWorker;
  automationEdits: typeof automationEdits;
  automations: typeof automations;
  benchmark: typeof benchmark;
  billing: typeof billing;
  buffer: typeof buffer;
  cardThemes: typeof cardThemes;
  cards: typeof cards;
  crons: typeof crons;
  e2e: typeof e2e;
  email: typeof email;
  "evals/setupAnswers": typeof evals_setupAnswers;
  feedback: typeof feedback;
  funnel: typeof funnel;
  hooks: typeof hooks;
  http: typeof http;
  "lib/ai/chat": typeof lib_ai_chat;
  "lib/ai/client": typeof lib_ai_client;
  "lib/ai/generate": typeof lib_ai_generate;
  "lib/ai/pricing": typeof lib_ai_pricing;
  "lib/ai/research": typeof lib_ai_research;
  "lib/ai/setup": typeof lib_ai_setup;
  "lib/ai/testStream": typeof lib_ai_testStream;
  "lib/ai/themes": typeof lib_ai_themes;
  "lib/ai/write": typeof lib_ai_write;
  "lib/allowlist": typeof lib_allowlist;
  "lib/analytics": typeof lib_analytics;
  "lib/apiToken": typeof lib_apiToken;
  "lib/budget": typeof lib_budget;
  "lib/buffer": typeof lib_buffer;
  "lib/card": typeof lib_card;
  "lib/cardDesign": typeof lib_cardDesign;
  "lib/cardFonts": typeof lib_cardFonts;
  "lib/crypto": typeof lib_crypto;
  "lib/dedupe": typeof lib_dedupe;
  "lib/draftName": typeof lib_draftName;
  "lib/email": typeof lib_email;
  "lib/hookPayload": typeof lib_hookPayload;
  "lib/limits": typeof lib_limits;
  "lib/owner": typeof lib_owner;
  "lib/plan": typeof lib_plan;
  "lib/playbook": typeof lib_playbook;
  "lib/runLog": typeof lib_runLog;
  "lib/schedule": typeof lib_schedule;
  "lib/serverEvents": typeof lib_serverEvents;
  "lib/sourceHistory": typeof lib_sourceHistory;
  "lib/standardWebhooks": typeof lib_standardWebhooks;
  "lib/templates": typeof lib_templates;
  owner: typeof owner;
  playbooks: typeof playbooks;
  productUpdates: typeof productUpdates;
  push: typeof push;
  pushSend: typeof pushSend;
  referrals: typeof referrals;
  runs: typeof runs;
  status: typeof status;
  tokens: typeof tokens;
  users: typeof users;
  views: typeof views;
  webhooks: typeof webhooks;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
