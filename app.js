(() => {
  "use strict";

  const MODEL_URL = "best_hemoglobin_model.onnx";
  const META_URL = "model_meta.json";
  const TARGET_SIZE = 224;
  const RESIZE_STEP_LIMIT = TARGET_SIZE * 2;
  const LAPLACIAN_VARIANCE_BLUR_LIMIT = 50;
  const SELF_TEST_TOLERANCE_GDL = 0.3;
  const FLIP_AGREEMENT_LIMIT_GDL = 0.5;

  const statusElement = document.getElementById("status");
  const fileInput = document.getElementById("image-file");
  const preview = document.getElementById("preview");
  const estimateButton = document.getElementById("estimate-button");
  const estimateForm = document.getElementById("estimate-form");
  const resultSection = document.getElementById("result");
  const estimateValue = document.getElementById("estimate-value");
  const estimateRange = document.getElementById("estimate-range");
  const agreement = document.getElementById("agreement");
  const qualityWarnings = document.getElementById("quality-warnings");
  const trainingRangeNote = document.getElementById("training-range-note");
  const disclaimer = document.getElementById("disclaimer");
  const trainingScaleLabel = document.getElementById("training-scale-label");
  const rangeSummary = document.getElementById("range-summary");
  const trainingSummary = document.getElementById("training-summary");
  const metricMae = document.getElementById("metric-mae");
  const metricRmse = document.getElementById("metric-rmse");
  const metricR2 = document.getElementById("metric-r2");
  const selfTestSection = document.getElementById("self-test");
  const selfTestStatus = document.getElementById("self-test-status");
  const selfTestRows = document.getElementById("self-test-rows");

  let modelSession;
  let modelMeta;
  let previewUrl;
  let selfTestStarted = false;

  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";

  function setStatus(message, isError) {
    statusElement.textContent = message;
    statusElement.setAttribute("role", isError ? "alert" : "status");
  }

  async function fetchJson(url) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Could not load ${url} (${response.status}).`);
    }
    return response.json();
  }

  function validateMetadata(meta) {
    const validArray = (value) => Array.isArray(value) && value.length === 3 &&
      value.every((number) => Number.isFinite(number));
    if (!validArray(meta.imagenet_mean) || !validArray(meta.imagenet_std) ||
        meta.imagenet_std.some((number) => number <= 0) ||
        !Number.isFinite(meta.error_range?.half_width_80pct_gdl) ||
        !Number.isFinite(meta.test_metrics?.MAE) ||
        !Number.isFinite(meta.test_metrics?.RMSE) ||
        !Number.isFinite(meta.test_metrics?.R2) ||
        !Array.isArray(meta.training_hb_range_gdl) ||
        meta.training_hb_range_gdl.length !== 2 ||
        !meta.training_hb_range_gdl.every((number) => Number.isFinite(number)) ||
        typeof meta.disclaimer !== "string") {
      throw new Error("model_meta.json is missing valid preprocessing or reporting values.");
    }
  }

  async function initialize() {
    if (!window.ort) {
      throw new Error("The ONNX Runtime library did not load. Check your internet connection and reload.");
    }
    const [meta, session] = await Promise.all([
      fetchJson(META_URL),
      ort.InferenceSession.create(MODEL_URL, { executionProviders: ["wasm"] })
    ]);
    validateMetadata(meta);
    if (!session.inputNames.includes("image") || !session.outputNames.includes("hb_gdl")) {
      throw new Error("The ONNX model does not match the required image / hb_gdl input and output contract.");
    }
    modelMeta = meta;
    modelSession = session;
    disclaimer.textContent = meta.disclaimer;
    disclaimer.textContent += ` Typical error is about 1.5 g/dL (metadata validation/test MAE: ${meta.test_metrics.MAE.toFixed(2)} g/dL).`;
    const [trainingMin, trainingMax] = meta.training_hb_range_gdl;
    trainingScaleLabel.textContent = `${trainingMin}–${trainingMax} g/dL represented in training`;
    rangeSummary.textContent =
      `The displayed estimate is ±${meta.error_range.half_width_80pct_gdl} g/dL. Roughly 80% of errors on validation/test data fell within this range.`;
    trainingSummary.textContent = `${trainingMin}–${trainingMax} g/dL in the supplied model metadata.`;
    metricMae.textContent = meta.test_metrics.MAE.toFixed(2);
    metricRmse.textContent = meta.test_metrics.RMSE.toFixed(2);
    metricR2.textContent = meta.test_metrics.R2.toFixed(3);
    estimateButton.disabled = !fileInput.files.length;
    setStatus("Model ready.");
    if (new URLSearchParams(location.search).get("selftest") === "1") {
      runSelfTest();
    }
  }

  function canvasContext(canvas) {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) {
      throw new Error("This browser could not create an image-processing canvas.");
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    return context;
  }

  // Keep resize policy here so it can be adjusted easily if fixture results differ.
  function resizeWholeImage(bitmap) {
    let source = bitmap;
    let width = bitmap.width;
    let height = bitmap.height;

    while (Math.max(width, height) > RESIZE_STEP_LIMIT) {
      const nextWidth = Math.max(1, Math.floor(width / 2));
      const nextHeight = Math.max(1, Math.floor(height / 2));
      const smaller = document.createElement("canvas");
      smaller.width = nextWidth;
      smaller.height = nextHeight;
      canvasContext(smaller).drawImage(source, 0, 0, width, height, 0, 0, nextWidth, nextHeight);
      source = smaller;
      width = nextWidth;
      height = nextHeight;
    }

    const canvas = document.createElement("canvas");
    canvas.width = TARGET_SIZE;
    canvas.height = TARGET_SIZE;
    canvasContext(canvas).drawImage(source, 0, 0, width, height, 0, 0, TARGET_SIZE, TARGET_SIZE);
    return canvas;
  }

  function getQualityWarnings(imageData) {
    const { data, width, height } = imageData;
    const luminance = new Float32Array(width * height);
    let total = 0;
    for (let pixel = 0; pixel < luminance.length; pixel += 1) {
      const offset = pixel * 4;
      const value = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
      luminance[pixel] = value;
      total += value;
    }
    const average = total / luminance.length;
    const warnings = [];
    if (average < 45) warnings.push("This image is very dark; the estimate may be unreliable.");
    if (average > 210) warnings.push("This image is very bright or overexposed; the estimate may be unreliable.");

    let laplacianTotal = 0;
    let laplacianSquaredTotal = 0;
    let count = 0;
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const index = y * width + x;
        const laplacian = luminance[index - width] + luminance[index + width] +
          luminance[index - 1] + luminance[index + 1] - 4 * luminance[index];
        laplacianTotal += laplacian;
        laplacianSquaredTotal += laplacian * laplacian;
        count += 1;
      }
    }
    const laplacianVariance = laplacianSquaredTotal / count -
      (laplacianTotal / count) ** 2;
    if (laplacianVariance < LAPLACIAN_VARIANCE_BLUR_LIMIT) {
      warnings.push("This image appears very blurry; the estimate may be unreliable.");
    }
    return warnings;
  }

  function toTensor(imageData, flipHorizontal) {
    const { data, width, height } = imageData;
    const planeSize = width * height;
    const tensorData = new Float32Array(3 * planeSize);
    const means = modelMeta.imagenet_mean;
    const stds = modelMeta.imagenet_std;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const sourceX = flipHorizontal ? width - 1 - x : x;
        const sourceOffset = (y * width + sourceX) * 4;
        const targetOffset = y * width + x;
        for (let channel = 0; channel < 3; channel += 1) {
          const value = data[sourceOffset + channel] / 255;
          tensorData[channel * planeSize + targetOffset] =
            (value - means[channel]) / stds[channel];
        }
      }
    }
    return new ort.Tensor("float32", tensorData, [1, 3, height, width]);
  }

  async function decodeImage(blob) {
    try {
      return await createImageBitmap(blob, { imageOrientation: "from-image" });
    } catch (error) {
      throw new Error(`Could not decode this image. Choose a supported image file. ${error.message}`);
    }
  }

  async function prepareImage(blob) {
    const bitmap = await decodeImage(blob);
    try {
      const canvas = resizeWholeImage(bitmap);
      const imageData = canvasContext(canvas).getImageData(0, 0, TARGET_SIZE, TARGET_SIZE);
      return { imageData, warnings: getQualityWarnings(imageData) };
    } finally {
      bitmap.close();
    }
  }

  async function predictTensor(tensor) {
    const outputs = await modelSession.run({ image: tensor });
    const output = outputs.hb_gdl;
    if (!output || output.data.length < 1 || !Number.isFinite(output.data[0])) {
      throw new Error("The model returned an invalid Hb prediction.");
    }
    return output.data[0];
  }

  function showResult(firstPrediction, flippedPrediction, warnings) {
    const estimate = (firstPrediction + flippedPrediction) / 2;
    const halfWidth = modelMeta.error_range.half_width_80pct_gdl;
    const lower = estimate - halfWidth;
    const upper = estimate + halfWidth;
    const [trainingMin, trainingMax] = modelMeta.training_hb_range_gdl;

    estimateValue.textContent = `${estimate.toFixed(1)} g/dL`;
    estimateRange.textContent =
      `Likely range: ${lower.toFixed(1)}–${upper.toFixed(1)} g/dL. Roughly 80% of errors on validation/test data fell within this range.`;
    const difference = Math.abs(firstPrediction - flippedPrediction);
    agreement.textContent = difference < FLIP_AGREEMENT_LIMIT_GDL
      ? `Flipped-image predictions agree (absolute difference ${difference.toFixed(2)} g/dL).`
      : `Flipped-image predictions disagree (absolute difference ${difference.toFixed(2)} g/dL); treat the result as unreliable.`;
    qualityWarnings.replaceChildren();
    warnings.forEach((warning) => {
      const item = document.createElement("li");
      item.textContent = warning;
      qualityWarnings.append(item);
    });
    if (estimate < trainingMin || estimate > trainingMax) {
      trainingRangeNote.textContent =
        `This estimate is outside the training Hb range (${trainingMin}–${trainingMax} g/dL).`;
    } else {
      trainingRangeNote.textContent = "";
    }
    resultSection.hidden = false;
  }

  fileInput.addEventListener("change", () => {
    resultSection.hidden = true;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    const file = fileInput.files[0];
    if (!file) {
      preview.hidden = true;
      estimateButton.disabled = true;
      return;
    }
    if (!file.type.startsWith("image/")) {
      preview.hidden = true;
      estimateButton.disabled = true;
      setStatus("Unsupported file. Choose an image such as a JPEG or PNG.", true);
      return;
    }
    previewUrl = URL.createObjectURL(file);
    preview.src = previewUrl;
    preview.hidden = false;
    estimateButton.disabled = !modelSession;
    if (modelSession) setStatus("Image selected. Ready to estimate.");
  });

  estimateForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = fileInput.files[0];
    if (!file || !modelSession) {
      setStatus("Choose a supported image and wait for the model to finish loading.", true);
      return;
    }
    estimateButton.disabled = true;
    setStatus("Preparing image and running inference…");
    try {
      const { imageData, warnings } = await prepareImage(file);
      const firstPrediction = await predictTensor(toTensor(imageData, false));
      const flippedPrediction = await predictTensor(toTensor(imageData, true));
      showResult(firstPrediction, flippedPrediction, warnings);
      setStatus("Estimate complete.");
    } catch (error) {
      setStatus(`Estimation failed: ${error.message}`, true);
    } finally {
      estimateButton.disabled = false;
    }
  });

  function appendSelfTestRow(file, expected, prediction, difference, passed) {
    const row = document.createElement("tr");
    [file, expected.toFixed(3), prediction.toFixed(3), difference.toFixed(3), passed ? "PASS" : "FAIL"]
      .forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      });
    selfTestRows.append(row);
  }

  async function runSelfTest() {
    if (selfTestStarted) return;
    selfTestStarted = true;
    selfTestSection.hidden = false;
    selfTestStatus.textContent = "Running sample predictions…";
    const results = [];
    let failed = false;
    try {
      const entries = await fetchJson("expected_predictions.json");
      if (!Array.isArray(entries)) throw new Error("expected_predictions.json must contain an array.");
      for (const entry of entries) {
        try {
          if (typeof entry.file !== "string" || !entry.file.startsWith("sample_images/") ||
              !Number.isFinite(entry.expected_pred_gdl)) {
            throw new Error("Invalid expected_predictions.json entry.");
          }
          const response = await fetch(entry.file);
          if (!response.ok) throw new Error(`Could not load ${entry.file} (${response.status}).`);
          const { imageData } = await prepareImage(await response.blob());
          const prediction = await predictTensor(toTensor(imageData, false));
          const difference = Math.abs(prediction - entry.expected_pred_gdl);
          const passed = difference < SELF_TEST_TOLERANCE_GDL;
          if (!passed) failed = true;
          appendSelfTestRow(entry.file, entry.expected_pred_gdl, prediction, difference, passed);
          results.push({
            file: entry.file,
            expected_pred_gdl: entry.expected_pred_gdl,
            browser_prediction: prediction,
            absolute_difference: difference,
            result: passed ? "PASS" : "FAIL"
          });
        } catch (error) {
          failed = true;
          const row = document.createElement("tr");
          const cell = document.createElement("td");
          cell.colSpan = 5;
          cell.textContent = `${entry.file || "Unknown file"}: FAIL — ${error.message}`;
          row.append(cell);
          selfTestRows.append(row);
          results.push({ file: entry.file, result: `FAIL — ${error.message}` });
        }
      }
      console.table(results);
      selfTestStatus.textContent = failed
        ? "Self-test finished with one or more failures."
        : "Self-test passed for all samples.";
    } catch (error) {
      selfTestStatus.textContent = `Self-test failed: ${error.message}`;
      setStatus(`Self-test failed: ${error.message}`, true);
    }
  }

  window.addEventListener("pagehide", () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  });

  initialize().catch((error) => {
    setStatus(`Could not initialize the estimator: ${error.message}`, true);
  });
})();
