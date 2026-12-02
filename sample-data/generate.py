"""Generates the sample datasets for PR070N Gantt (generic project tasks, no real organisations)."""
import csv, random
from datetime import date, timedelta

HEAD = ["TaskID", "Task", "Phase", "Owner", "Start", "End", "Progress", "Milestone", "Predecessors", "Icon", "Status", "Budget", "Notes"]

# (id, task, phase, owner, start, end, progress%, milestone, preds, icon, status, budget, notes)
T = [
    ("T01", "Project kick-off", "1. Initiate", "Alex", "2026-10-05", "2026-10-05", 100, 1, "", "flag", "Done", 0, "Sponsor sign-off"),
    ("T02", "Stakeholder interviews", "1. Initiate", "Alex", "2026-10-06", "2026-10-16", 100, 0, "T01", "check", "Done", 12000, ""),
    ("T03", "Requirements catalogue", "1. Initiate", "Priya", "2026-10-12", "2026-10-30", 100, 0, "T02", "check", "Done", 18000, ""),
    ("T04", "Scope approved", "1. Initiate", "Alex", "2026-11-02", "2026-11-02", 100, 1, "T03", "star", "Done", 0, "Gate 1"),
    ("T05", "Information architecture", "2. Design", "Sam", "2026-11-03", "2026-11-17", 100, 0, "T04", "check", "Done", 22000, ""),
    ("T06", "Wireframes", "2. Design", "Sam", "2026-11-10", "2026-11-27", 90, 0, "T05", "", "On track", 26000, ""),
    ("T07", "Visual design system", "2. Design", "Lerato", "2026-11-16", "2026-12-11", 65, 0, "T05", "", "On track", 34000, "Tokens + components"),
    ("T08", "Accessibility review", "2. Design", "Lerato", "2026-12-07", "2026-12-15", 10, 0, "T07", "warning", "At risk", 8000, "Waiting on vendor"),
    ("T09", "Design sign-off", "2. Design", "Alex", "2026-12-16", "2026-12-16", 0, 1, "T06;T07;T08", "flag", "Planned", 0, "Gate 2"),
    ("T10", "Content model", "3. Build", "Priya", "2026-11-23", "2026-12-04", 80, 0, "T05", "", "On track", 15000, ""),
    ("T11", "CMS setup", "3. Build", "Jordan", "2026-11-30", "2026-12-18", 40, 0, "T10", "", "On track", 30000, ""),
    ("T12", "Front-end components", "3. Build", "Mia", "2026-12-07", "2027-01-22", 15, 0, "T07", "", "On track", 64000, ""),
    ("T13", "Search integration", "3. Build", "Jordan", "2026-12-14", "2027-01-15", 0, 0, "T11", "clock", "Planned", 28000, ""),
    ("T14", "Data migration scripts", "3. Build", "Ravi", "2026-11-25", "2026-12-23", 30, 0, "T10", "warning", "At risk", 21000, "Legacy export gaps"),
    ("T15", "Analytics tagging", "3. Build", "Ravi", "2027-01-11", "2027-01-27", 0, 0, "T12", "", "Planned", 9000, ""),
    ("T16", "Build complete", "3. Build", "Alex", "2027-01-29", "2027-01-29", 0, 1, "T12;T13;T14;T15", "star", "Planned", 0, "Gate 3"),
    ("T17", "Functional testing", "4. Test & launch", "Noah", "2027-01-18", "2027-02-05", 0, 0, "T12", "", "Planned", 24000, ""),
    ("T18", "Performance testing", "4. Test & launch", "Noah", "2027-02-01", "2027-02-10", 0, 0, "T16", "", "Planned", 11000, ""),
    ("T19", "User acceptance testing", "4. Test & launch", "Priya", "2027-02-08", "2027-02-19", 0, 0, "T17;T18", "person", "Planned", 14000, ""),
    ("T20", "Content freeze", "4. Test & launch", "Priya", "2027-02-19", "2027-02-19", 0, 1, "T19", "", "Planned", 0, ""),
    ("T21", "Go-live", "4. Test & launch", "Alex", "2027-02-24", "2027-02-24", 0, 1, "T20", "flag", "Planned", 0, "Launch"),
    ("T22", "Hypercare", "4. Test & launch", "Jordan", "2027-02-25", "2027-03-12", 0, 0, "T21", "", "Planned", 16000, ""),
    ("T23", "Training sessions", "5. Change", "Lerato", "2027-01-25", "2027-02-12", 0, 0, "T16", "", "Planned", 10000, ""),
    ("T24", "Comms plan", "5. Change", "Mia", "2026-11-09", "2026-12-04", 85, 0, "T04", "", "On track", 6000, ""),
    ("T25", "Launch campaign", "5. Change", "Mia", "2027-02-15", "2027-03-05", 0, 0, "T24;T21", "", "Planned", 20000, ""),
    ("T26", "Vendor contract renewal", "5. Change", "Ravi", "2026-11-02", "2026-11-20", 50, 0, "", "cross", "Late", 4000, "Overdue"),
]

with open("project_tasks.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(HEAD)
    for r in T:
        w.writerow(r)

# Reference-style dataset: three workstreams, status-driven colours, deadlines around "today" (Dec 2026).
REF_HEAD = ["TaskID", "Task", "Project", "Owner", "Status", "Start", "End", "Deadline", "Progress", "Milestone", "Predecessors", "Icon", "Budget", "Notes"]
REF = [
    ("R01", "Model schema design", "Tabular", "Thandi M.", "Completed", "2026-10-26", "2026-11-13", "2026-11-13", 100, 0, "", "", 18000, "Star schema signed off"),
    ("R02", "Calculation groups", "Tabular", "Thandi M.", "In Progress", "2026-11-09", "2026-12-04", "2026-12-04", 70, 0, "R01", "", 14000, "Time-intelligence items"),
    ("R03", "Row-level security", "Tabular", "Kabelo D.", "In Progress", "2026-11-16", "2026-12-18", "2026-12-18", 45, 0, "R01", "", 12000, ""),
    ("R04", "Partition refresh tuning", "Tabular", "Kabelo D.", "Overdue", "2026-11-02", "2026-11-27", "2026-11-27", 80, 0, "", "", 9000, "Waiting on gateway upgrade"),
    ("R05", "Executive dashboard", "Power BI", "Ayesha K.", "Testing", "2026-11-16", "2026-12-11", "2026-12-11", 85, 0, "R01", "", 22000, "UAT with sponsors"),
    ("R06", "Drill-through reports", "Power BI", "Ayesha K.", "In Progress", "2026-11-23", "2026-12-24", "2026-12-24", 35, 0, "", "", 16000, ""),
    ("R07", "Paginated statements", "Power BI", "Johan V.", "Completed", "2026-10-26", "2026-11-20", "2026-11-20", 100, 0, "", "", 11000, ""),
    ("R08", "Usage metrics app", "Power BI", "Johan V.", "Overdue", "2026-11-12", "2026-11-28", "2026-11-28", 60, 0, "", "", 7000, "Tenant setting pending"),
    ("R09", "Regional KPI cards", "Frontline", "Naledi P.", "In Progress", "2026-11-30", "2027-01-15", "2027-01-15", 15, 0, "R07", "", 19000, ""),
    ("R10", "Mobile layout", "Frontline", "Naledi P.", "Testing", "2026-11-16", "2026-12-05", "2026-12-05", 90, 0, "", "", 8000, "Device testing"),
    ("R11", "Field team training", "Frontline", "Sipho N.", "In Progress", "2026-12-07", "2027-01-08", "2027-01-08", 0, 0, "R10", "", 10000, ""),
    ("R12", "Pilot rollout", "Frontline", "Sipho N.", "Completed", "2026-10-27", "2026-11-18", "2026-11-18", 100, 0, "", "", 6000, ""),
]
with open("reference_tasks.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(REF_HEAD)
    for r in REF:
        w.writerow(r)

# Large dataset for performance testing (2,000 tasks, 40 groups, chained dependencies).
random.seed(7)
base = date(2026, 6, 1)
owners = ["Alex", "Priya", "Sam", "Lerato", "Jordan", "Mia", "Ravi", "Noah"]
with open("large_2000_tasks.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(HEAD)
    for i in range(2000):
        g = i // 50
        s = base + timedelta(days=g * 7 + random.randint(0, 60))
        ms = random.random() < 0.05
        e = s if ms else s + timedelta(days=random.randint(2, 40))
        prog = random.choice([0, 0, 10, 25, 50, 75, 90, 100])
        pred = f"L{i - 1:04d}" if i % 50 and random.random() < 0.4 else ""
        status = "Done" if prog == 100 else random.choice(["On track", "On track", "At risk", "Planned"])
        icon = {"Done": "check", "At risk": "warning"}.get(status, "")
        w.writerow([f"L{i:04d}", f"Work package {i + 1}", f"Stream {g + 1:02d}", random.choice(owners), s.isoformat(), e.isoformat(), prog, int(ms), pred, icon, status, random.randint(1, 90) * 1000, ""])
print("ok")
