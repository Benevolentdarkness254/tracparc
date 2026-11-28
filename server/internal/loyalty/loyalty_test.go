package loyalty

import "testing"

func TestTierForBoundaries(t *testing.T) {
	cases := []struct {
		count    int
		wantTier string
		wantDisc float64
	}{
		{0, "standard", 0},
		{9, "standard", 0},
		{10, "silver", 5},
		{29, "silver", 5},
		{30, "gold", 10},
		{1000, "gold", 10},
	}
	for _, c := range cases {
		tier, disc := TierFor(c.count, DefaultTiers)
		if tier != c.wantTier || disc != c.wantDisc {
			t.Errorf("TierFor(%d) = %s/%v, want %s/%v",
				c.count, tier, disc, c.wantTier, c.wantDisc)
		}
	}
}

func TestTierForCustomConfig(t *testing.T) {
	// A SACCO may set its own thresholds; the highest met rung wins.
	tiers := []Tier{
		{Tier: "standard", MinParcels: 0, DiscountPct: 0},
		{Tier: "silver", MinParcels: 5, DiscountPct: 8},
		{Tier: "gold", MinParcels: 20, DiscountPct: 15},
	}
	if tier, disc := TierFor(7, tiers); tier != "silver" || disc != 8 {
		t.Errorf("TierFor(7) = %s/%v, want silver/8", tier, disc)
	}
	// Below every non-zero threshold still resolves to a defined answer.
	if tier, _ := TierFor(0, tiers); tier != "standard" {
		t.Errorf("TierFor(0) = %s, want standard", tier)
	}
}

func TestNextTier(t *testing.T) {
	name, min, ok := NextTier(3, DefaultTiers)
	if !ok || name != "silver" || min != 10 {
		t.Errorf("NextTier(3) = %s/%d/%v, want silver/10/true", name, min, ok)
	}
	if _, _, ok := NextTier(30, DefaultTiers); ok {
		t.Errorf("NextTier(30) ok = true, want false (already top tier)")
	}
}

func TestDefaultTiersOrdered(t *testing.T) {
	for i := 1; i < len(DefaultTiers); i++ {
		if DefaultTiers[i].MinParcels <= DefaultTiers[i-1].MinParcels {
			t.Fatalf("DefaultTiers not ascending at %d", i)
		}
	}
	if DefaultTiers[0].Tier != "standard" || DefaultTiers[0].MinParcels != 0 {
		t.Fatalf("first default tier must be standard at 0, got %+v", DefaultTiers[0])
	}
}
