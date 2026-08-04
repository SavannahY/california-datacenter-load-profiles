# California Data Center Load Profiles

Open, reproducible hourly load profiles for screening data-center scenarios in California capacity-expansion studies, with a BRIDGES-for-CA integration draft.

> **Important:** the hourly files in this repository are modeling profiles, not utility-meter measurements. Each file is labeled as synthetic or source-derived. Public sources support the assumptions and interpretation; they do not provide these exact 8760 values.

![Annual profile comparison](figures/profiles_annual_daily_average.svg)

## Included profiles

| Profile | Meaning | Peak | Mean | Annual energy | Status |
|---|---|---:|---:|---:|---|
| `flat_500mw` | 500 MW is actual modeled load | 500 MW | 500 MW | 4.380 TWh | Recommended first BRIDGES run |
| `custom_500mw_peak_lf90` | 500 MW is peak load; annual load factor is 90% | 500 MW | 450 MW | 3.942 TWh | Synthetic sensitivity case |
| `cec_500mw_request_67pct` | 500 MW is requested service capacity; CEC utilization assumption is applied | 335 MW | 335 MW | 2.9346 TWh | California planning interpretation |

The third profile should **not** be used when “500 MW” already means operating data-center load. It is included because the California Energy Commission distinguishes requested capacity from expected maximum demand.

## Repository layout

```text
data/generated/       Generated 8760 profiles and summary statistics
data/source_registry/ Public-source registry with URLs and usage notes
figures/              24-hour and annual comparison charts
bridges/              Draft BRIDGES technology and CAPEX input templates
scripts/              Deterministic profile generator
workbook/             Human-readable review workbook
```

## Load-profile methodology

### 1. Flat baseload

The initial profile follows the project advisor's recommendation:

```text
load[h] = 500 MW, for h = 1 ... 8760
```

It has a 100% load factor and 4.38 TWh annual electricity demand. It is deliberately simple and is useful for testing model integration.

### 2. Custom baseload

The custom profile is deterministic and reproducible. It combines:

- ±2.5% seasonal modulation;
- ±1.5% hourly modulation;
- a 0.5% weekend reduction;
- four 24-hour maintenance windows at 65% of the underlying load;
- one eight-hour maintenance window per 30-day block at 80% of the underlying load.

A bounded linear calibration then enforces:

```text
maximum load = 500 MW
annual mean  = 450 MW
load factor  = 90%
minimum load = 325 MW (65% of peak)
```

These parameters are assumptions, not empirical California measurements. Edit `scripts/generate_profiles.mjs` to create alternative scenarios.

### 3. CEC requested-capacity interpretation

The CEC's supporting methodology for the 2025 IEPR applies a 67% utilization factor to requested data-center capacity to estimate maximum operating demand. Therefore:

```text
500 MW requested capacity × 67% = 335 MW expected maximum demand
```

The included file is flat at 335 MW solely to isolate this capacity-definition effect. The CEC source does not assert that every hour equals 335 MW.

## BRIDGES-for-CA integration

`bridges/DatacenterTechnology.csv` contains three mutually exclusive supply options:

1. grid supply;
2. `BTM-solarbattery_countyX`;
3. `BTM-gas_countyX`.

Replace `countyX` consistently with the selected county identifier. The grid row is enabled. BTM rows are disabled until their hourly residual electricity/gas profiles and costs are supplied.

Keep three quantities separate:

```text
service load = computing-facility electricity requirement
grid load    = service load minus on-site supply, adjusted for battery charging/discharging
gas load     = on-site gas-generation fuel input
```

For BTM solar and battery:

```text
grid_load[h] = service_load[h] - solar_to_load[h]
               - battery_discharge[h] + grid_to_battery[h]
```

The BTM model—not an assumed shape—should generate the 8760 residual grid profile. The CAPEX template uses BRIDGES' `TechnologyType, Cost, 2020...2050` layout. Populate the 2025, 2030, 2035, 2040 and 2045 anchor values from the BTM model; do not invent missing costs.

## Sources

Sources are ordered from California-specific planning inputs to broader technical context.

1. **California Energy Commission — Supporting Document for the 2025 IEPR Forecast, Data Center Methodology Memo.** Supports the 67% requested-capacity utilization scenario.
   https://www.energy.ca.gov/sites/default/files/2026-04/Data_Center_Methodology_Memo_ada.pdf

2. **Lawrence Berkeley National Laboratory — 2024 United States Data Center Energy Usage Report.** National historical energy use and future-demand scenarios; it does not provide the repository's exact hourly profiles.
   https://eta.lbl.gov/publications/2024-lbnl-data-center-energy-usage-report

3. **U.S. Department of Energy — Clean Energy Resources to Meet Data Center Electricity Demand.** Supports treating data centers as large loads that often need continuous, firm supply.
   https://www.energy.gov/oe/clean-energy-resources-meet-data-center-electricity-demand

4. **U.S. Department of Energy — Monitoring Oscillations from Large Data Centers.** Notes that AI training centers can exhibit synchronized short-timescale fluctuations; those dynamics are outside this hourly capacity-expansion dataset.
   https://www.energy.gov/oe/articles/monitoring-oscillations-large-data-centers

5. **U.S. EPA — Catalog of CHP Technologies.** Reference for selecting and parameterizing a future BTM-gas prime mover; gas efficiency and cost are intentionally not assigned in the current draft.
   https://www.epa.gov/chp/chp-technologies

6. **Stanford EAO — BRIDGES_for_CA, develop branch.** Source for the technology-table conventions and CAPEX lookup layout.
   https://github.com/Stanford-EAO/BRIDGES_for_CA/tree/develop

A machine-readable registry is available in `data/source_registry/sources.csv`.

## Reproduce the data

Node.js 18 or newer is sufficient; the generator has no third-party dependencies.

```bash
node scripts/generate_profiles.mjs
```

The timestamps use a non-leap 8760-hour year and are labeled `local_standard_time`; daylight-saving duplication/omission is intentionally excluded for capacity-expansion modeling.

## Limitations

- No utility-metered California data-center load trace was located in the cited public sources.
- The custom profile is a transparent sensitivity case, not a claim about a typical facility.
- Cooling-weather dependence, workload migration, demand response and AI sub-hourly oscillations require separate scenarios.
- BTM gas requires an explicit prime-mover choice before gas intensity, emissions and cost can be populated.

## License

Code and repository-authored synthetic data are released under the MIT License. Linked source documents retain their original ownership and terms.
