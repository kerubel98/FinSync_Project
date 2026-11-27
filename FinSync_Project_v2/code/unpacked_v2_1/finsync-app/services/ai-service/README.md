# ai-service — Phase 3 (not yet built)

Owns `AIRecommendationEngine` and `TrustGraph`. Needs real Phase 1–2 usage data; don't train on synthetic data.
The engine's constructor takes `ITrustGraph` / `IBehaviorModel` interfaces (DIP), never concrete classes.
