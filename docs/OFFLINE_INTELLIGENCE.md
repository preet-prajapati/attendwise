# Understanding the four-week outlook

Open **Insights → Outlook** and select an active subject. The engine runs on the device with no network or language model calls. No simulation changes your attendance.

## Reading your results

- **Now** uses confirmed marks and opening balances. **Projected** adds expected attendance for the next 28 calendar days including today, up to the semester end. Ongoing classes are included until they end. Both use subject-specific units.
- **How this prediction works** compares three estimates. The baseline uses six weeks. The other two use the latest fortnight or the corresponding weekday, with a weight of three additional observations at the baseline rate to reduce sensitivity to tiny samples.
- **What changed the forecast?** starts with today's weekly template repeated. It then applies dated timetable changes, calendar exceptions and cancellations in order. This compares schedules rather than tracking when you edited them. A 60-minute partial mark with 30 minutes attended contributes 0.5 of a session, or 0.5 hours under an hourly policy.
- **Pending** shows how much unresolved recent marks could change the final total if all were present or absent. This is a scenario comparison. It holds the future rate fixed. Actually marking those classes can retrain the model and shift the result.
- **Four-week target** is the attendance needed by the end of the window. A class is essential when skipping it alone would prevent reaching that target. Essential classes may be insufficient by themselves. The interactive best result assumes every unselected class is attended. Compare it with the lowest rate during the absence and check college rules independently.

## Model selection

At least three dated marks from the last 42 days and an upcoming class are required. Imported balances, cancelled classes, future records and unresolved classes do not train the models. Partial credit is proportional to attendance time. For each of eight past seven-day windows ending with today, we fit each model using only earlier dates and compare its weighted predicted rate with the observed weekly rate. Weeks without observations or with fewer than three prior recent marks are skipped.

The app keeps the baseline unless there are at least four usable weeks and another model reduces mean absolute error by at least one percentage point. These past scores help choose the model and can be optimistic. They do not measure future accuracy.

## Reproducible synthetic comparison

Run `npm ci` and `npx vitest run tests/prediction.test.ts`. The fixture has 16 weeks of one-hour classes. The fictional student misses Mondays and attends Wednesdays and Fridays. Twelve deterministic masks hide marks in the first 12 weeks. The final four weeks are held out intact. Mask percentages are thresholds, so individual runs may hide slightly different fractions.

Mean absolute error in percentage points for the **upcoming four weeks alone** is shown below. Lower is better.

| Mask setting | Six-week baseline | Selected model |
| --- | ---: | ---: |
| 0% | 0.00 | 0.00 |
| 20% | 4.68 | 2.93 |
| 40% | 9.36 | 6.94 |

This deliberately repetitive example favors weekday prediction. It does not establish accuracy on real students. Irregular schedules, selective marking, changes in habits or limited data can make any estimate misleading. See [the tests](../tests/prediction.test.ts) for the exact masks and [impact cases](../tests/impact.test.ts) for labs and holidays.
