# ad-service — Phase 3 (not yet built)

Owns `AdvertiserCampaign`. New targeting = new `ITargetingStrategy` implementation (OCP), never a branch
inside the campaign class. Depends on ai-service's TrustGraph; build after it.
