# AirWatch

Air quality today and a forecast for tomorrow, in simple words.
IBM-CBSE AI project, group B6, Mukand Lal Public School, Class 12 B.

Team: Gurpreet Singh, Goransh, Divyanshu, Harman Vaglay, Inderjeet.

## What it does
- Shows the current AQI of a city on the Indian National AQI scale (Good to Severe) with colours.
- Forecasts the next 24 hours with a machine learning model (ridge regression) trained in the browser.
- Tells students, elderly people and people with asthma what to do, and shows a clear Safe / Be careful / Avoid box for outdoor PT and sports.
- Shows the last 5 days and the forecast on a chart, and which pollutant matters most.

## How it works
1. **Data:** hourly PM2.5, PM10, NO2, SO2, CO and O3 for the last 60 days from the [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api) (CAMS atmosphere model, Copernicus / ECMWF).
2. **AQI:** CPCB breakpoints. PM and gases use a 24 hour average, CO and ozone an 8 hour average. The highest sub-index is the AQI.
3. **Model:** one ridge regression per forecast hour (1 to 24), using the AQI now, 1, 3, 6, 12 and 24 hours ago, the 24 hour mean, and the hour of the day.
4. **Test:** the model is trained on the earlier 80% of the data and tested on the newest 20%. The app shows how it compares with the simple guess "the air will not change". On some days and cities the simple guess is as good for 24 hours ahead, and the app says so.

## Run it
Open `index.html` in a browser with internet. No install. Data is fetched live from Open-Meteo.
If live data cannot be loaded, the page switches to clearly labelled **demo data** (simulated, not real).

## Develop
```
node tests/test_core.js     # tests for the AQI formula, model and data parser
python3 build.py            # joins src/core.js into src/template.html and writes index.html
```

## Limits
- Values come from an air quality model, not from a sensor at school, so they can differ from official CPCB stations. Official values: https://airquality.cpcb.gov.in/AQI_India/
- The forecast uses only past air quality, not weather, so sudden weather changes are not predicted.
- Health advice is general guidance, not medical advice.

## Credits
Data: Open-Meteo.com, based on CAMS global atmospheric composition forecasts. AQI breakpoints: CPCB National AQI.
