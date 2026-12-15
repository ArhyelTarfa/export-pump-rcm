// Starting data: the real records from the Export Pump RCM Toolkit. Loaded once, the first time the server starts.
export const DEFAULT_SETTINGS = {
 "triggers": {
  "overhaul": 60,
  "inspect": 75,
  "watch": 85,
  "afterRepair": 90,
  "bearingMax": 80
 },
 "ratedFlow": 179,
 "vibration": {
  "velWatch": 4.5,
  "velAct": 7.1,
  "accWatch": null,
  "accAct": null
 },
 "testIntervalMonths": 1,
 "roundsPerDay": 2,
 "lists": {
  "status": [
   "Running",
   "Standby",
   "Down"
  ],
  "oil": [
   "OK",
   "Low",
   "Dirty / milky"
  ],
  "packing": [
   "None",
   "Drips",
   "Stream"
  ],
  "belts": [
   "OK",
   "Slack",
   "Worn / cracked",
   "Broken"
  ],
  "noise": [
   "Normal",
   "Unusual"
  ],
  "dampener": [
   "Steady",
   "Swinging"
  ],
  "otherLeaks": [
   "None",
   "Yes"
  ],
  "testState": [
   "Running",
   "Down"
  ],
  "readingType": [
   "Routine",
   "After repair"
  ],
  "points": [
   "Motor NDE",
   "Motor DE",
   "Gearbox input NDE",
   "Gearbox input DE",
   "Gearbox output NDE",
   "Gearbox output DE"
  ],
  "consequence": [
   "Safety / environment",
   "Safety",
   "Production",
   "Production / cost",
   "Cost only"
  ],
  "taskType": [
   "Condition-based",
   "Condition + time-based",
   "Time-based",
   "Failure-finding",
   "Run to failure",
   "Redesign"
  ]
 },
 "pumpSpec": "Model 1550 · 4.000 in piston · 60 rpm · 179 BPH rated · gear 5.92:1 · sheave 2.77:1 · motor 37 kW at 990 rpm · 52 BHP"
};

export const SEED_TESTS = [{"date": "2023-12-07", "pump": "P-101A", "state": "Running", "flow_bph": 162, "efficiency": 90.5, "reading_type": "Routine", "note": "Overhauled before this test"}, {"date": "2023-12-07", "pump": "P-101B", "state": "Running", "flow_bph": 170, "efficiency": 94.9, "reading_type": "Routine", "note": null}, {"date": "2023-12-07", "pump": "P-101C", "state": "Running", "flow_bph": 149.5, "efficiency": 83.5, "reading_type": "Routine", "note": "Overhauled before this test"}, {"date": "2023-12-07", "pump": "P-101D", "state": "Running", "flow_bph": 172, "efficiency": 96, "reading_type": "Routine", "note": "Overhauled before this test"}, {"date": "2023-12-07", "pump": "P-101E", "state": "Running", "flow_bph": 149, "efficiency": 83.2, "reading_type": "Routine", "note": null}, {"date": "2024-03-05", "pump": "P-101A", "state": "Running", "flow_bph": 114, "efficiency": 63.69, "reading_type": "Routine", "note": null}, {"date": "2024-03-05", "pump": "P-101B", "state": "Running", "flow_bph": 135, "efficiency": 75.42, "reading_type": "Routine", "note": null}, {"date": "2024-03-05", "pump": "P-101C", "state": "Running", "flow_bph": 96, "efficiency": 53.63, "reading_type": "Routine", "note": "Inspection recommended"}, {"date": "2024-03-05", "pump": "P-101D", "state": "Running", "flow_bph": 147, "efficiency": 82.12, "reading_type": "Routine", "note": null}, {"date": "2024-03-05", "pump": "P-101E", "state": "Running", "flow_bph": 103, "efficiency": 57.54, "reading_type": "Routine", "note": "Inspection recommended"}, {"date": "2025-04-27", "pump": "P-101A", "state": "Running", "flow_bph": 164, "efficiency": 91.6, "reading_type": "Routine", "note": "Inspection recommended"}, {"date": "2025-04-27", "pump": "P-101B", "state": "Running", "flow_bph": 172, "efficiency": 96, "reading_type": "Routine", "note": null}, {"date": "2025-04-27", "pump": "P-101C", "state": "Running", "flow_bph": 28.5, "efficiency": 15.9, "reading_type": "Routine", "note": null}, {"date": "2025-04-27", "pump": "P-101D", "state": "Running", "flow_bph": 144, "efficiency": 79, "reading_type": "Routine", "note": null}, {"date": "2025-04-27", "pump": "P-101E", "state": "Running", "flow_bph": 71, "efficiency": 39.7, "reading_type": "Routine", "note": "Inspection recommended"}, {"date": "2025-07-15", "pump": "P-101A", "state": "Running", "flow_bph": 177, "efficiency": 98, "reading_type": "Routine", "note": null}, {"date": "2025-07-15", "pump": "P-101B", "state": "Running", "flow_bph": 161, "efficiency": 89.9, "reading_type": "Routine", "note": null}, {"date": "2025-07-15", "pump": "P-101C", "state": "Running", "flow_bph": 167, "efficiency": 93, "reading_type": "Routine", "note": null}, {"date": "2025-07-15", "pump": "P-101D", "state": "Running", "flow_bph": 161, "efficiency": 89.9, "reading_type": "Routine", "note": null}, {"date": "2025-07-15", "pump": "P-101E", "state": "Running", "flow_bph": 152, "efficiency": 84.9, "reading_type": "Routine", "note": null}, {"date": "2026-04-28", "pump": "P-101A", "state": "Down", "flow_bph": null, "efficiency": null, "reading_type": "Routine", "note": "Down: defective shaft bearing"}, {"date": "2026-04-28", "pump": "P-101B", "state": "Running", "flow_bph": 150, "efficiency": 83.7, "reading_type": "Routine", "note": "Inspection done"}, {"date": "2026-04-28", "pump": "P-101C", "state": "Running", "flow_bph": 156, "efficiency": 87, "reading_type": "Routine", "note": "Inspection done"}, {"date": "2026-04-28", "pump": "P-101D", "state": "Running", "flow_bph": 75, "efficiency": 41, "reading_type": "Routine", "note": "Inspection done"}, {"date": "2026-04-28", "pump": "P-101E", "state": "Running", "flow_bph": 136, "efficiency": 75.9, "reading_type": "Routine", "note": "Inspection done"}];

// Condition monitoring route report (date not recorded on the report)
export const SEED_VIBRATION = [{"pump": "P-101B", "point": "Motor NDE", "vel_v": 1.1, "vel_h": 0.9, "vel_a": 1.3, "acc_v": 0.55, "acc_h": 0.68}, {"pump": "P-101B", "point": "Motor DE", "vel_v": 1.4, "vel_h": 1, "vel_a": 1.2, "acc_v": 1.46, "acc_h": 0.89}, {"pump": "P-101B", "point": "Gearbox input NDE", "vel_v": 1.8, "vel_h": 1.6, "vel_a": 1.7, "acc_v": 0.39, "acc_h": 0.89}, {"pump": "P-101B", "point": "Gearbox input DE", "vel_v": 1.6, "vel_h": 1.6, "vel_a": 1.8, "acc_v": 0.91, "acc_h": 0.9}, {"pump": "P-101C", "point": "Motor NDE", "vel_v": 1.9, "vel_h": 1.2, "vel_a": 3.1, "acc_v": 1.27, "acc_h": 3.08}, {"pump": "P-101C", "point": "Motor DE", "vel_v": 2.3, "vel_h": 1.1, "vel_a": 2.8, "acc_v": 0.88, "acc_h": 1.4}, {"pump": "P-101C", "point": "Gearbox input NDE", "vel_v": 2.8, "vel_h": 2, "vel_a": 2.7, "acc_v": 0.34, "acc_h": 0.4}, {"pump": "P-101C", "point": "Gearbox input DE", "vel_v": 2.8, "vel_h": 1.9, "vel_a": 2.6, "acc_v": 0.56, "acc_h": 0.37}, {"pump": "P-101D", "point": "Motor NDE", "vel_v": 3.2, "vel_h": 1.8, "vel_a": 2.4, "acc_v": 0.71, "acc_h": 0.64}, {"pump": "P-101D", "point": "Motor DE", "vel_v": 2.6, "vel_h": 2.4, "vel_a": 2.7, "acc_v": 0.85, "acc_h": 0.65}, {"pump": "P-101D", "point": "Gearbox input NDE", "vel_v": 4.1, "vel_h": 2.1, "vel_a": 3.9, "acc_v": 0.23, "acc_h": 0.2}, {"pump": "P-101D", "point": "Gearbox input DE", "vel_v": 3.6, "vel_h": 2, "vel_a": 4.1, "acc_v": 0.34, "acc_h": 0.26}, {"pump": "P-101E", "point": "Motor NDE", "vel_v": 3.4, "vel_h": 2.1, "vel_a": 2.9, "acc_v": 0.4, "acc_h": 0.71}, {"pump": "P-101E", "point": "Motor DE", "vel_v": 2.6, "vel_h": 2.2, "vel_a": 3.1, "acc_v": 0.71, "acc_h": 0.64}, {"pump": "P-101E", "point": "Gearbox input NDE", "vel_v": 4.3, "vel_h": 2.2, "vel_a": 4.1, "acc_v": 0.73, "acc_h": 0.54}, {"pump": "P-101E", "point": "Gearbox input DE", "vel_v": 3.2, "vel_h": 2.7, "vel_a": 4.3, "acc_v": 0.81, "acc_h": 0.65}];

export const SEED_RCM = [
 {
  "ord": 1,
  "part": "Pump unit: suction and discharge valves",
  "func": "Let crude in and out in one direction",
  "how_fails": "Output falls below rated",
  "failure_mode": "LOO – Low output",
  "cause": "Seat or disc wear, debris, broken spring",
  "effect": "Flow and efficiency drop; export capacity lost",
  "consequence": "Production",
  "warning": "Volumetric efficiency falls; discharge pressure drops",
  "task": "Volumetric efficiency test; inspect valves at trigger",
  "task_type": "Condition-based",
  "interval": "Monthly test; inspect below 75%",
  "who": "Mechanical + LACT operator",
  "record_on": "Volumetric test"
 },
 {
  "ord": 2,
  "part": "Pump unit: plunger packing",
  "func": "Seal the plunger",
  "how_fails": "Leaks; output falls",
  "failure_mode": "ELP – External leakage (process)",
  "cause": "Packing wear, poor adjustment",
  "effect": "Crude leak, fire and environmental risk, lower flow",
  "consequence": "Safety / environment",
  "warning": "Visible drips at the stuffing box",
  "task": "Check packing leak on daily round; adjust or replace",
  "task_type": "Condition-based",
  "interval": "Daily check; replace when leak becomes a stream",
  "who": "Operator; mechanical to replace",
  "record_on": "Round sheet"
 },
 {
  "ord": 3,
  "part": "Pump unit: cylinder liner and piston",
  "func": "Hold pressure and move crude",
  "how_fails": "Output falls below rated",
  "failure_mode": "LOO – Low output",
  "cause": "Wear, scoring, debris",
  "effect": "Efficiency loss",
  "consequence": "Production",
  "warning": "Efficiency keeps falling after valves are fixed",
  "task": "Inspect liner and piston at overhaul",
  "task_type": "Condition-based",
  "interval": "When efficiency is below 60%",
  "who": "Mechanical",
  "record_on": "Volumetric test"
 },
 {
  "ord": 4,
  "part": "Power transmission: V-belts and sheaves",
  "func": "Carry motor power to the pump",
  "how_fails": "Slips or breaks",
  "failure_mode": "NOI – Noise / BRD – Breakdown",
  "cause": "Slack, worn or misaligned belts",
  "effect": "Noise, slip, low flow; pump stops (P-101B, Jan 2026)",
  "consequence": "Production",
  "warning": "Squeal, slack, glazed or cracked belts",
  "task": "Check tension and condition; re-tension or replace as a set",
  "task_type": "Condition-based",
  "interval": "Weekly",
  "who": "Mechanical",
  "record_on": "Round sheet"
 },
 {
  "ord": 5,
  "part": "Power transmission: gearbox (5.92:1)",
  "func": "Reduce speed to the crank",
  "how_fails": "Noisy, overheats or seizes",
  "failure_mode": "NOI – Noise / OHE – Overheating",
  "cause": "Low or dirty oil, gear wear",
  "effect": "Pump stops",
  "consequence": "Production",
  "warning": "Low oil level, hot casing, new noise",
  "task": "Check oil level; change oil",
  "task_type": "Condition + time-based",
  "interval": "Daily level check; oil change per OEM",
  "who": "Operator; mechanical",
  "record_on": "Round sheet; Round sheet (vibration)"
 },
 {
  "ord": 6,
  "part": "Power end: shaft and crank bearings",
  "func": "Support the rotating shaft",
  "how_fails": "Overheats or seizes",
  "failure_mode": "OHE – Overheating / VIB – Vibration",
  "cause": "Lubrication loss, wear, misalignment",
  "effect": "Pump stops (P-101A, Apr 2026)",
  "consequence": "Production",
  "warning": "Rising housing temperature, knocking, vibration",
  "task": "Measure bearing housing temperature; listen for knocks",
  "task_type": "Condition-based",
  "interval": "Temperature every round (act above 80 °C); vibration at each survey",
  "who": "Mechanical",
  "record_on": "Round sheet; Round sheet (vibration)"
 },
 {
  "ord": 7,
  "part": "Lubrication system",
  "func": "Supply oil to the power end",
  "how_fails": "Low level or pressure",
  "failure_mode": "PDE – Parameter deviation",
  "cause": "Leaks, worn lube pump, contamination",
  "effect": "Bearing and gear damage",
  "consequence": "Production",
  "warning": "Low level, dark or milky oil",
  "task": "Check level and colour; top up; change oil",
  "task_type": "Condition + time-based",
  "interval": "Daily; change per OEM",
  "who": "Operator",
  "record_on": "Round sheet"
 },
 {
  "ord": 8,
  "part": "Miscellaneous: pulsation dampener",
  "func": "Smooth pressure pulses",
  "how_fails": "Loses pre-charge",
  "failure_mode": "PDE – Parameter deviation / VIB – Vibration",
  "cause": "Bladder leak, gas loss",
  "effect": "Pulsation damages valves and piping; low flow",
  "consequence": "Production / cost",
  "warning": "Discharge gauge needle swings",
  "task": "Check nitrogen pre-charge",
  "task_type": "Condition-based",
  "interval": "Monthly",
  "who": "Mechanical",
  "record_on": "Volumetric test"
 },
 {
  "ord": 9,
  "part": "Pump unit: suction strainer",
  "func": "Keep debris out",
  "how_fails": "Blocks",
  "failure_mode": "PLU – Plugged",
  "cause": "Debris, wax, scale",
  "effect": "Cavitation, low flow, valve damage",
  "consequence": "Production",
  "warning": "Suction pressure falls",
  "task": "Check suction pressure; clean strainer",
  "task_type": "Condition-based",
  "interval": "Daily reading; clean when pressure drops",
  "who": "Operator",
  "record_on": "Round sheet"
 },
 {
  "ord": 10,
  "part": "Piping and flange joints",
  "func": "Contain crude",
  "how_fails": "Leaks",
  "failure_mode": "ELP – External leakage (process)",
  "cause": "Vibration loosening, corrosion",
  "effect": "Leak, fire and environmental risk",
  "consequence": "Safety / environment",
  "warning": "Stains, drips, loose bolts",
  "task": "Leak check on daily round",
  "task_type": "Condition-based",
  "interval": "Daily",
  "who": "Operator",
  "record_on": "Round sheet"
 },
 {
  "ord": 11,
  "part": "Control and monitoring: relief valve",
  "func": "Protect against overpressure",
  "how_fails": "Does not open when needed",
  "failure_mode": "Hidden failure",
  "cause": "Stuck or set point drift",
  "effect": "Overpressure, rupture",
  "consequence": "Safety",
  "warning": "None: only a test shows it",
  "task": "Function test or bench test",
  "task_type": "Failure-finding",
  "interval": "Per site safety rules (e.g. yearly)",
  "who": "Instrument",
  "record_on": "SAP (test result in the notification)"
 },
 {
  "ord": 12,
  "part": "Driver: electric motor (own ISO 14224 class)",
  "func": "Drive the pump",
  "how_fails": "Won't start or overheats",
  "failure_mode": "FTS – Fail to start / OHE – Overheating",
  "cause": "Winding insulation, motor bearings",
  "effect": "Pump unavailable",
  "consequence": "Production",
  "warning": "High current, hot casing, noise",
  "task": "Read current and temperature; vibration at each survey; insulation test",
  "task_type": "Condition-based",
  "interval": "Monthly reading; insulation test yearly",
  "who": "Electrical",
  "record_on": "Volumetric test; Round sheet (vibration)"
 }
];
