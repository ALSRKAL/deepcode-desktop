# Models added on the website after an app was built

Owner request 2026-12-28: any OpenCode model the owner adds to a plan must work.

- The gateway decides which models an account has. The desktop host asks it (`GET /v1/models`)
  and shows that list; names shipped in `deepcode-builtin.json` are only a starting point.
- The agent process does not ask the gateway. For a provider whose access is
  `deepcode-account` it accepts a model name it does not know and gives it the general model
  rule (`modelMatch: ".*"`). The gateway still refuses names outside the account's plan.
- The host keeps the strict check, so a model removed from the plan is not selectable, and the
  agent's model list still shows only names it knows.
- Providers with their own API key keep the strict check in both places.
