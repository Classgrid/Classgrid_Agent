# Super Admin: Model-Specific Credit Grants

## Goal
Allow Super Admins to grant credits either for **All Models** (default, existing behavior) or for a **specific AI model** from a dropdown in the Grant Credits modal.

## Changes

### 1. Database Schema (`server/src/models/User.js`)
- Add `model_credits` under `ai_tokens`: a map/object keyed by `modelId`, each storing:
  - `balance` (Number)
  - `total_granted` (Number)
  - `start_date` (Date)
  - `end_date` (Date)
  - `paused` (Boolean)
  - `revoked` (Boolean)

### 2. Credit Checking & Deduction (`server/src/services/ai-credits.service.js`)
- Update `hasEnoughTokens`, `creditsAvailable`, and `deductTokens` to accept/use the requested `modelId`.
- Deduction priority:
  1. Free weekly pool (if eligible)
  2. Model-specific gifted credits (`ai_tokens.model_credits[modelId]`, if active and not expired)
  3. General gifted credits ("All Models", `ai_tokens.promotion_credits_balance`)
  4. Paid top-up credits (`ai_tokens.ai_credits_balance`)

### 3. Super Admin Controller (`server/src/controllers/super-admin/ai-credits-admin.controller.js`)
- Update `grantCredits` and `grantOrgCredits` to accept `modelId` (optional; `"all"` or omitted = All Models).
- When `modelId` is a specific model, add/update `ai_tokens.model_credits.<modelId>` using the same expiry rule (expired pool resets to new amount; active pool increments).
- Record `modelId` in `AiCreditTransaction` metadata/notes.

### 4. Super Admin UI (`client/src/features/superadmin/components/GrantCredits.tsx` & `useAiUsage.ts`)
- Add a **Model** dropdown in the Grant Credits modal with:
  - `All Models` (default)
  - All active Classgrid AI models
- Pass `modelId` in the grant mutation payload.
