// Package track answers "where is the parcel?" with two redundant
// paradigms: milestone tracking (the route ladder plus the handoff log —
// evidence-grade, works offline) and GPS tracking (the vehicle's latest
// fix — live, best-effort). Either alone is enough; the answer says which
// one is speaking.
package track

import "time"

// Position is one GPS fix from a crew device.
type Position struct {
	Lat        float64   `json:"lat"`
	Lon        float64   `json:"lon"`
	RecordedAt time.Time `json:"recorded_at"`
}

// State is the merged answer.
type State struct {
	Milestones  []string  `json:"milestones"`
	Index       int       `json:"index"` // -1: nothing reached yet
	Label       string    `json:"label"` // ladder[Index]
	LastHandoff string    `json:"last_handoff_depot,omitempty"`
	VehicleID   int64     `json:"vehicle_id,omitempty"`
	GPS         *Position `json:"gps,omitempty"`
	GPSStale    bool      `json:"gps_stale"`
	Source      string    `json:"location_source"` // milestone+gps | milestone | gps | none
}

// GPSStaleAfter is how old a fix may be and still count as live.
const GPSStaleAfter = 15 * time.Minute

// Milestones builds the ladder: origin -> stages -> destination.
func Milestones(origin, destination string, stages []string) []string {
	out := make([]string, 0, len(stages)+2)
	out = append(out, origin)
	out = append(out, stages...)
	return append(out, destination)
}

// IndexOf finds a depot on the ladder; -1 when it is not on this route
// (or empty). Unknown depots are loud: they simply do not advance anyone.
func IndexOf(ladder []string, depot string) int {
	if depot == "" {
		return -1
	}
	for i, m := range ladder {
		if m == depot {
			return i
		}
	}
	return -1
}

// Locate merges the paradigms. The milestone is the FURTHEST handoff of
// either the parcel itself or the vehicle it rides on: the manifest
// advances every parcel aboard when any one of them is handed over.
func Locate(ladder []string, ownHandoff, vehicleHandoff string,
	vehicleID int64, gps *Position, now time.Time) State {

	st := State{
		Milestones:  ladder,
		Index:       -1,
		LastHandoff: ownHandoff,
		VehicleID:   vehicleID,
	}

	own := IndexOf(ladder, ownHandoff)
	veh := IndexOf(ladder, vehicleHandoff)
	st.Index = own
	if veh > st.Index {
		st.Index = veh
		st.LastHandoff = vehicleHandoff
	}
	if st.Index >= 0 {
		st.Label = ladder[st.Index]
	}

	if gps != nil {
		st.GPS = gps
		st.GPSStale = now.Sub(gps.RecordedAt) > GPSStaleAfter
	}

	switch {
	case st.Index >= 0 && gps != nil:
		st.Source = "milestone+gps"
	case st.Index >= 0:
		st.Source = "milestone"
	case gps != nil:
		st.Source = "gps"
	default:
		st.Source = "none"
	}
	return st
}