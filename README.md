# FerriNova Browser Hb estimate

This is a static, browser-only hemoglobin photo estimator. The ONNX model runs
locally in the browser; the app does not upload user-selected images.

## Live deployment

FerriNova is deployed on Vercel at:
<https://ferrinova-haemoglobin.vercel.app/>

## Model and training notebook

The deployed browser app uses the ONNX model
[`best_hemoglobin_model.onnx`](best_hemoglobin_model.onnx). It loads locally
through ONNX Runtime Web and is not sent to a server for inference.

The model training and experimental work are documented in the Kaggle notebook:
<https://www.kaggle.com/code/adnannn07/ferrinova-conjuntiva>

## Project structure

- `index.html`, `app.js`, `main.js`, and `style.css` are the app. `style.css`
  and `main.js` provide the FerriNova landing-page styling and interactions;
  `app.js` handles image preprocessing and ONNX inference.
- `best_hemoglobin_model.onnx` and `model_meta.json` are the model and its
  preprocessing/reporting metadata.
- `sample_images/` and `expected_predictions.json` provide the self-test inputs.
- ONNX Runtime Web 1.20.1 and its WASM runtime are loaded from jsDelivr.

The app loads the ONNX Runtime library/WASM files from jsDelivr and fetches the
model and metadata from the same static site. The self-test also reads its
provided expected-predictions file and sample images from that site.

## Run locally

From the project root, run:

```text
python -m http.server 8000
```

Then open <http://localhost:8000>. `file://` will not work because the model and
WASM files need to be loaded over HTTP.

## Self-test

Open <http://localhost:8000/?selftest=1>. The app runs every entry in
`expected_predictions.json` through preprocessing and inference without flip
averaging. It prints a table in the page and browser console; a sample passes
when the absolute difference from `expected_pred_gdl` is less than 0.3 g/dL.

If a sample fails, a usual cause is a resize difference. The resize strategy is
isolated in `resizeWholeImage()` in `app.js`, making the method easy to adjust
and compare with the training pipeline. In the current browser run, five samples
passed and `India_78.jpg` differed by just over the 0.3 g/dL tolerance, likely
because the browser's high-quality canvas resize differs from training.

## Deployment

The live website is hosted on Vercel at
<https://ferrinova-haemoglobin.vercel.app/>. It can also be deployed as a static
site: use no build command and set the project root as the output directory.
No backend, database, or build step is required.

## Limitations

This is a research prototype, not a medical device, and must not be used to
diagnose or rule out anemia. Typical error is about 1.5 g/dL. It was trained on
photos from one phone with a light-controlling attachment, so ordinary phone
photos may be unreliable. The model does not verify that a photo shows an eye.

## Frontend assistance

GitHub Copilot was used to help design and implement the frontend. The specific
underlying AI model was not specified in the project information.

## License

This project is licensed under the [MIT License](LICENSE).
