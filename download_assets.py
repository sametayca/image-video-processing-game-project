import urllib.request
import os
import sys

# Corrected paths: downloading vision_bundle.mjs
files = {
    "libs/vision_bundle.js": [
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/vision_bundle.mjs",
        "https://unpkg.com/@mediapipe/tasks-vision@0.10.8/vision_bundle.mjs"
    ],
    "libs/vision_wasm_internal.js": [
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/wasm/vision_wasm_internal.js",
        "https://unpkg.com/@mediapipe/tasks-vision@0.10.8/wasm/vision_wasm_internal.js"
    ],
    "libs/vision_wasm_internal.wasm": [
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/wasm/vision_wasm_internal.wasm",
        "https://unpkg.com/@mediapipe/tasks-vision@0.10.8/wasm/vision_wasm_internal.wasm"
    ],
    "models/face_landmarker.task": [
        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
    ]
}

# Create directories
os.makedirs("libs", exist_ok=True)
os.makedirs("models", exist_ok=True)

print("Starting download of MediaPipe assets locally...")
errors = 0

for local_path, urls in files.items():
    # If file already exists and is not empty, skip downloading it to save time
    if os.path.exists(local_path) and os.path.getsize(local_path) > 0:
        print(f"Skipping (already exists): {local_path}")
        continue
        
    print(f"\nDownloading: {local_path}")
    success = False
    for url in urls:
        try:
            print(f"  Trying URL: {url}")
            req = urllib.request.Request(
                url, 
                headers={'User-Agent': 'Mozilla/5.0'}
            )
            with urllib.request.urlopen(req, timeout=30) as response:
                with open(local_path, 'wb') as out_file:
                    out_file.write(response.read())
            print("  Success!")
            success = True
            break
        except Exception as e:
            print(f"  Failed: {e}")
    if not success:
        print(f"ERROR: Could not download {local_path} from any URL.")
        errors += 1

if errors == 0:
    print("\nSUCCESS: All files downloaded locally!")
    sys.exit(0)
else:
    print(f"\nWARNING: {errors} file(s) failed to download.")
    sys.exit(1)
