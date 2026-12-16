# Report Fixes Implementation

## File 1: \modules/reports.js\

### Change A: Performance Summary (lines 86-115)

Replace the entire case block with:

\\\js
        case 'Performance Summary':
            headers = [['Metric', 'Value']];
            let intakeCount = 0;
            let deathCount = 0;
            let rehomedCount = 0;
            let hospitalizedCount = 0;
            let occupancyCounts = { Sanctuary: 0, Hospitalized: 0, OPD: 0, 'Isolation Area': 0, Rehomed: 0, Deceased: 0 };

            state.animals.forEach(animal => {
                if (animal.status !== 'deleted') {
                    const admissionKeys = ['sanctuaryAdmissionDate', 'hospitalAdmissionDate', 'arrivalDate', 'admissionDate'];
                    const isIntake = admissionKeys.some(key => animal.admissionContext?.[key] && dateFilter({ date: animal.admissionContext[key] }));
                    if (isIntake) intakeCount++;
                    const isDeceased = animal.deceased && animal.deceased.date && dateFilter({ date: animal.deceased.date });
                    if (isDeceased) deathCount++;
                    const isRehomed = animal.dischargePlan && (animal.dischargePlan.destination === 'Rehomed' || animal.dischargePlan.destination === 'Client') && animal.dischargePlan.dischargeDate && dateFilter({ date: animal.dischargePlan.dischargeDate });
                    if (isRehomed) rehomedCount++;
                    const isHospitalized = animal.hospitalization && animal.hospitalization.admissionDate && dateFilter({ date: animal.hospitalization.admissionDate });
                    if (isHospitalized) hospitalizedCount++;
                    if (occupancyCounts.hasOwnProperty(animal.location)) occupancyCounts[animal.location]++;
                }
            });

            const treatmentCount = state.stockHistory.filter(h =>
                h.type === 'Consumed' &&
                h.reason?.startsWith('Treatment for') &&
                dateFilter(h)
            ).length;

            const filteredDonations = state.donations.filter(dateFilter);
            const totalDonationsSummary = filteredDonations.reduce((sum, d) => sum + (parseFloat(d.amount) || 0), 0);
            const filteredCosts = state.monthlyCosts.filter(dateFilter);
            const totalCostsSummary = filteredCosts.reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0);

            rows = [
                ['Intake Count', intakeCount],
                ['Death Count', deathCount],
                ['Net Change (Intake - Death)', intakeCount - deathCount],
                ['Rehomed Count', rehomedCount],
                ['Hospitalized / OPD Count', hospitalizedCount],
                ['Treatment Count', treatmentCount],
                ['—— Current Occupancy ——', ''],
                ...Object.entries(occupancyCounts).filter(([_, v]) => v > 0).map(([k, v]) => [k, v]),
                ['—— Financial ——', ''],
                ['Total Donations (LKR)', totalDonationsSummary.toFixed(2)],
                ['Total Costs (LKR)', totalCostsSummary.toFixed(2)],
                ['Net Financial Status (LKR)', (totalDonationsSummary - totalCostsSummary).toFixed(2)]
            ];
            break;
\\\

### Change B: Master List (line 52)

Change: \.status !== 'deleted'\ to \.status !== 'deleted' && a.location !== 'Deceased'\

---

## File 2: \modules/stock.js\

### Change C: addStockHistory (lines 6-21)

Add \date = null\ parameter, use \date || today()\ instead of \	oday()\.

---

## File 3: \modules/animals.js\

### Change D: Location dropdown (line 307)

Add 'Deceased' to the options array.

### Change E: Treat modal date field (after notes input ~line 730)

Insert: \<input id="treatDate" type="date" value="\">\

### Change F: performTreatment (~line 767)

Read \	reatDate\ input and pass it to \ddStockHistory\ as 5th argument.
