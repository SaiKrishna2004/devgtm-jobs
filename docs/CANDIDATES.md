# Candidate companies (for your approval; nothing here is verified or ingested)

How this list was made: I guessed about 290 dev-tool and infra company names, and for each asked the six documented ATS endpoints whether a board with that name exists (public, read-only; Ashby, Greenhouse, Lever, SmartRecruiters, Recruitee; Workable is left out, see SCALING.md section 6). 118 names had a board. I removed the ones already tracked and the ones that are not dev tools. **A board existing under a name proves nothing.** "axiom" on Greenhouse is a law firm; "prisma" on Recruitee is a Dutch care provider. `npm run verify-sources` decides: the board's own name must match, its links must point at the company's domain, and the company needs a GitHub org or docs site. Whatever fails stays out.

"Jobs" is the total on the board (all functions), not GTM. GTM is typically 10-40% of it.

| # | Company | Board (ATS:slug) | Jobs | Category | Why it is a dev-tool / infra company |
|---|---|---|---|---|---|
| 1 | Algolia | greenhouse:algolia | 26 | Search API | Search and discovery API with SDKs for every language; sold to developers |
| 2 | Anyscale | ashby:anyscale | 24 | AI infra | Company behind Ray, the open-source distributed compute framework |
| 3 | Apideck | recruitee:apideck | 3 | Unified API | One API for many SaaS integrations; the real Recruitee fixture board |
| 4 | Apollo GraphQL | ashby:apollo-graphql | 7 | API platform | GraphQL platform: Apollo Client, Server and GraphOS |
| 5 | AssemblyAI | greenhouse:assemblyai | 17 | AI API | Speech-to-text API for developers |
| 6 | Baseten | ashby:baseten | 114 | AI infra | Model inference platform and open-source Truss |
| 7 | Bandwidth | greenhouse:bandwidth | 31 | Communications API | Voice and messaging APIs and SDKs |
| 8 | Braintrust | ashby:braintrust | 37 | AI dev tools | Evals and observability for LLM apps |
| 9 | Buildkite | greenhouse:buildkite | 16 | CI/CD | CI platform with an open-source agent |
| 10 | Camunda | ashby:camunda | 54 | Workflow orchestration | Open-source process orchestration, sold to developers |
| 11 | Cerebras | ashby:cerebras | 111 | AI infra | Inference cloud and API on its own chips |
| 12 | Checkly | ashby:checkly | 2 | Observability | Monitoring as code (Playwright checks in CI) |
| 13 | CircleCI | greenhouse:circleci | 14 | CI/CD | Hosted CI/CD platform |
| 14 | Cloudinary | lever:cloudinary | 10 | Media API | Image and video API and SDKs |
| 15 | Cockroach Labs | greenhouse:cockroachlabs | 7 | Database | Distributed SQL database |
| 16 | Coder | ashby:coder | 29 | Developer productivity | Self-hosted cloud development environments (open source) |
| 17 | Cognition | ashby:cognition | 127 | AI dev tools | Devin, the AI software engineer |
| 18 | Cohere | ashby:cohere | 112 | AI infra | LLM API for enterprise developers |
| 19 | Contentful | greenhouse:contentful | 48 | Headless CMS | API-first content platform |
| 20 | Cribl | ashby:cribl | 72 | Observability | Data pipeline for logs and metrics |
| 21 | Dash0 | ashby:dash0 | 6 | Observability | OpenTelemetry-native observability |
| 22 | Deepgram | ashby:deepgram | 38 | AI API | Speech API and SDKs |
| 23 | Depot | ashby:depot | 2 | CI/CD | Faster container and CI builds |
| 24 | Descope | greenhouse:descope | 7 | Auth | Authentication APIs and SDKs |
| 25 | Doppler | ashby:doppler | 4 | Secrets management | Secrets platform with a CLI and SDKs |
| 26 | Elastic | greenhouse:elastic | 373 | Search / observability | Elasticsearch, Kibana, open source |
| 27 | ElevenLabs | ashby:elevenlabs | 91 | AI API | Voice AI API and SDKs |
| 28 | Endor Labs | greenhouse:endorlabs | 36 | Dev security | Software supply-chain and dependency security for developers |
| 29 | Fastly | greenhouse:fastly | 49 | Edge cloud | Edge compute and CDN with a developer API |
| 30 | Honeycomb | greenhouse:honeycomb | 17 | Observability | Observability for production systems |
| 31 | Infisical | ashby:infisical | 12 | Secrets management | Open-source secrets management |
| 32 | JFrog | greenhouse:jfrog | 86 | DevOps | Artifact management and software supply chain |
| 33 | Knock | ashby:knock | 2 | Notifications API | Notification infrastructure for developers |
| 34 | Kong | ashby:kong | 121 | API gateway | Open-source API gateway |
| 35 | Lightning AI | greenhouse:lightningai | 48 | AI dev tools | PyTorch Lightning and an AI development platform |
| 36 | LlamaIndex | ashby:llamaindex | 5 | AI frameworks | Open-source LLM data framework |
| 37 | Materialize | ashby:materialize | 5 | Database | Streaming SQL database |
| 38 | Mintlify | ashby:mintlify | 4 | Docs platform | Documentation platform for developer products |
| 39 | MongoDB | greenhouse:mongodb | 428 | Database | Document database, open source origins |
| 40 | Neo4j | greenhouse:neo4j | 57 | Database | Graph database |
| 41 | Netbird | ashby:netbird | 15 | Networking | Open-source zero-trust VPN |
| 42 | Netlify | greenhouse:netlify | 5 | Frontend cloud | Web deployment platform |
| 43 | New Relic | greenhouse:newrelic | 40 | Observability | Observability platform |
| 44 | Nylas | ashby:nylas | 3 | Communications API | Email, calendar and contacts API |
| 45 | Oligo | ashby:oligo | 4 | Dev security | Runtime application security |
| 46 | Optimizely | smartrecruiters:optimizely | 42 | Experimentation | Feature experimentation SDKs and a CMS; borderline, and the real SmartRecruiters fixture board |
| 47 | Orca Security | greenhouse:orcasecurity | 14 | Cloud security | Cloud security platform |
| 48 | PagerDuty | greenhouse:pagerduty | 51 | Incident response | Incident management for engineering teams |
| 49 | Prefect | ashby:prefect | 5 | Orchestration | Open-source workflow orchestration |
| 50 | Rerun | ashby:rerun | 4 | Developer tools | Open-source visualization SDK |
| 51 | Sanity | ashby:sanity | 33 | Headless CMS | Content platform with an API and SDKs |
| 52 | Scaleway | lever:scaleway | 38 | Cloud | European cloud provider with an API |
| 53 | SigNoz | ashby:signoz | 15 | Observability | Open-source observability. **India-founded** |
| 54 | SingleStore | greenhouse:singlestore | 39 | Database | Distributed SQL database |
| 55 | Snyk | ashby:snyk | 34 | Dev security | Developer-first security scanning |
| 56 | Socket | ashby:socket | 23 | Dev security | Open-source supply-chain security |
| 57 | Speakeasy | ashby:speakeasy | 5 | API tooling | SDK and docs generation from OpenAPI |
| 58 | StarTree | greenhouse:startree | 5 | Database | Apache Pinot analytics |
| 59 | Storyblok | greenhouse:storyblok | 9 | Headless CMS | API-first CMS |
| 60 | Sumo Logic | greenhouse:sumologic | 27 | Observability | Log analytics and observability |
| 61 | Svix | ashby:svix | 3 | Webhooks API | Webhooks as a service, open source |
| 62 | Tailscale | greenhouse:tailscale | 90 | Networking | WireGuard-based networking, open-source clients |
| 63 | Together AI | greenhouse:togetherai | 86 | AI infra | Inference and training cloud |
| 64 | Trigger.dev | ashby:triggerdev | 5 | Developer tools | Open-source background jobs |
| 65 | Twilio | greenhouse:twilio | 104 | Communications API | Communications APIs |
| 66 | Vonage | greenhouse:vonage | 32 | Communications API | Communications APIs |
| 67 | Vultr | ashby:vultr | 74 | Cloud | Cloud infrastructure with an API |
| 68 | Warp | ashby:warp | 17 | Developer tools | The agentic terminal |
| 69 | WorkOS | ashby:workos | 26 | Auth | Enterprise auth APIs (SSO, directory sync) |
| 70 | Zilliz | ashby:zilliz | 12 | Database | Milvus vector database |

**Dropped from the 118 as not dev tools or too ambiguous:** Amplitude, Mixpanel, Fullstory, Perplexity, Webflow, Zapier, Workato, Fivetran, 1Password, Atlan, LogRocket, Sendbird, Hightouch, Mux, Paragon, Clerk and Tinybird (tiny boards of 1-2 jobs, kept out for now), and slug collisions I know are other companies (Axiom, Prisma on Recruitee, Make, Bunny, Stream, Bubble, Neon, Merge, Hetzner).

**Not found on any of the six endpoints, by guessed name:** Postman, BrowserStack, Hasura, Appsmith (India-founded dev tools), and many others. They are probably on an ATS I did not probe or under a different board name. Say if you want specific ones chased by their real careers-page link.

**Concentration:** if every one of the 70 is admitted, MongoDB (428), Elastic (373), Twilio (104) and Cerebras (111) join Cloudflare and Datadog among the biggest boards by total jobs. GTM is a fraction of each, and the 2-per-company cap keeps any one company from filling a page, but the share of the board will move.

**Expected result:** the identity check will reject some of these. 70 candidates plus the 45 already in is about 115 if all pass; the aim was 90+ verified.
