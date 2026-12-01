# Demonstration and AWS handoff

## Walkthrough

See the [README](../README.md#test-the-workflow) for the current no-upload walkthrough with real UK offerings, confirmed credits, faculty settings, preferences, and approvals. See [prepared offerings](OFFERINGS.md) for source provenance and term preparation.

## Verification

`npm run check` covers the pure rules, prepared-source reconciliation, TypeScript, and production build. `npm run test:e2e` checks the real first-run catalog, setup-to-approval path, persisted lecture/lab schedules, legacy-data isolation, mobile layout, accessibility, and synthetic interaction edge cases.

## AWS implementation gate

The project plan requires prototype review before AWS implementation and a cost estimate before provisioning. This prototype implements that review milestone; successful AWS CLI authentication is independent of the frontend.

Before the hosted POC:

1. Review and accept the prototype and settle remaining university-specific rules. The current one-window-per-day form is an explicit prototype simplification.
2. Establish an OpenAPI contract with role-scoped responses. Preserve the shared TypeScript domain and matching rules. Faculty must receive only their own private preferences and assignments.
3. Estimate hosting, private PostgreSQL, storage, interface endpoints, Secrets Manager, logs, DNS, and other supporting services against the $50/month target. Configure alerts at $25/$40/$50. Do not count on alerts to cap spending.
4. Use an individual IAM identity or role for implementation. Use Cognito authorization-code login with PKCE for application users; no AWS access keys go into browser code or the repository.
5. Build the TypeScript CDK environment in us-east-1, versioned SQL migrations, repeatable seeds, and Lambda/API adapter. Amplify supplies frontend CloudFront delivery. Use private RDS and the planned Secrets Manager interface endpoint.
6. Serialize approvals by locking the affected faculty and section in a database transaction, rereading assignments and eligibility, and atomically writing the assignment and audit event. Also coordinate faculty/preference/section changes that can affect eligibility; browser locks are not a substitute for database transactions.
7. Re-run shared fixtures against local and Lambda execution, then test server authorization, real concurrent requests, expired Cognito sessions, deployment/recovery, and teardown before release.

## Local cleanup

Stop the Vite process with Ctrl+C. Reset planning clears changes for the selected prepared semester on the current origin. `dist/`, `test-results/`, and `playwright-report/` are generated and ignored by Git. This project creates no AWS resources during local setup, build, tests, or preview.
