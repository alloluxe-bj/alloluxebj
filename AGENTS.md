# Architecture rules
- Sale discussions reuse conversations/messages with an immutable, unique sale_id link; this prevents cross-sale message mixing.
- Sale conversation membership must revalidate the current beneficiary/assigned driver or admin/supervisor role at the database boundary; historical participant rows alone never authorize access.
- Shared promotions live in app_settings with authenticated reads and admin-only writes; creation validates the persisted state on the server, not browser storage.
- Never infer a missing purchase price for new catalogue entries; block their sale until the user confirms it, to preserve gain calculations.
- Validate minimum sale amounts with isArticleAmountAllowed in forms and server handlers; catalogue maxima are reference prices, never ceilings.
- Derive promo_gift from the validated line amount and explicit per-item gift choice; an explicit refusal overrides eligibility. Persist its snapshot in existing item JSON so deliveries retain gift status when promotion settings or prices change.
- Snapshot gift purchase costs per unit in item JSON and compute private gain breakdowns separately; never replace report gain fields with gift deductions or net sale profit.
