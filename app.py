import os
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import google.generativeai as genai
from dotenv import load_dotenv
import PIL.Image
from werkzeug.exceptions import HTTPException

# Load environment variables
load_dotenv()

app = Flask(__name__, static_folder='.')
CORS(app)

# Configure Gemini API (support common env var names)
API_KEY = (
    os.environ.get("GOOGLE_GENERATIVE_AI_API_KEY")
    or os.environ.get("GOOGLE_API_KEY")
)

if API_KEY:
    genai.configure(api_key=API_KEY)
else:
    print("Warning: Gemini API key is missing. Set GOOGLE_GENERATIVE_AI_API_KEY or GOOGLE_API_KEY.")

MODEL_NAME = os.environ.get("GEMINI_MODEL", "models/gemini-2.5-pro")
MODEL_TEMPERATURE = float(os.environ.get("GEMINI_TEMPERATURE", "0.7"))
MODEL_TOP_P = float(os.environ.get("GEMINI_TOP_P", "0.95"))
MODEL_TOP_K = int(os.environ.get("GEMINI_TOP_K", "40"))
MODEL_MAX_OUTPUT_TOKENS = int(os.environ.get("GEMINI_MAX_OUTPUT_TOKENS", "4096"))
MODEL_FALLBACKS = [
    MODEL_NAME,
    "models/gemini-2.5-pro",
    "models/gemini-2.5-flash",
    "gemini-1.5-flash-latest",
    "gemini-1.5-pro-latest",
    "gemini-1.0-pro",
]


def build_model_candidates():
    candidates = []
    # Start with preferred names.
    for raw in MODEL_FALLBACKS:
        candidates.append(raw)
        if not raw.startswith("models/"):
            candidates.append(f"models/{raw}")

    # Extend with models available for this API key/project.
    try:
        for model_info in genai.list_models():
            methods = getattr(model_info, "supported_generation_methods", []) or []
            if "generateContent" in methods:
                candidates.append(model_info.name)
    except Exception:
        # Keep preferred candidates only if listing fails.
        pass

    # Stable de-duplication preserving order.
    seen = set()
    ordered = []
    for name in candidates:
        normalized = name.strip()
        if normalized and normalized not in seen:
            seen.add(normalized)
            ordered.append(normalized)
    return ordered


def generate_with_fallback(prompt_or_parts):
    last_error = None
    generation_config = {
        "temperature": MODEL_TEMPERATURE,
        "top_p": MODEL_TOP_P,
        "top_k": MODEL_TOP_K,
        "max_output_tokens": MODEL_MAX_OUTPUT_TOKENS,
    }
    for name in build_model_candidates():
        try:
            model = genai.GenerativeModel(name)
            response = model.generate_content(
                prompt_or_parts,
                generation_config=generation_config
            )
            return response, name
        except Exception as err:
            last_error = err
            continue
    raise last_error


@app.errorhandler(Exception)
def handle_unexpected_error(error):
    if isinstance(error, HTTPException):
        return jsonify({"error": error.description}), error.code
    return jsonify({"error": f"Internal server error: {str(error)}"}), 500

@app.route('/')
def index():
    return send_from_directory('.', 'index.html')


@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({
        "ok": True,
        "model": MODEL_NAME,
        "fallbacks": MODEL_FALLBACKS,
        "generation_config": {
            "temperature": MODEL_TEMPERATURE,
            "top_p": MODEL_TOP_P,
            "top_k": MODEL_TOP_K,
            "max_output_tokens": MODEL_MAX_OUTPUT_TOKENS
        },
        "api_key_configured": bool(API_KEY)
    })

@app.route('/api/chat', methods=['POST'])
def chat():
    if not API_KEY:
        return jsonify({
            "error": "Gemini API key missing. Set GOOGLE_GENERATIVE_AI_API_KEY or GOOGLE_API_KEY."
        }), 500

    content_type = request.content_type or ""

    # Check if it's a multipart form (for images/files)
    if content_type.startswith('multipart/form-data'):
        message = request.form.get('message', '')
        context = request.form.get('context', '')
        file = request.files.get('file')
        
        prompt_parts = []
        if message:
            prompt_parts.append(f"Context: {context}\n\nUser: {message}")
            
        if file:
            # Check if it's an image
            if file.content_type.startswith('image/'):
                img = PIL.Image.open(file.stream)
                prompt_parts.append(img)
            else:
                # Text file handling
                try:
                    file_content = file.read().decode('utf-8')
                    prompt_parts.append(f"\n\nAnalyzed File (Content):\n{file_content}")
                except:
                    return jsonify({"error": "Failed to read file content"}), 400
        
        try:
            response, used_model = generate_with_fallback(prompt_parts)
            return jsonify({"reply": response.text, "model": used_model})
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # Fallback to JSON for normal chat
    data = request.get_json(silent=True) or {}
    message = data.get('message')
    context = data.get('context', '')
    
    if not message:
        return jsonify({"error": "No message provided"}), 400
    
    prompt = f"Context: {context}\n\nUser: {message}\n\nAssistant:"
    
    try:
        response, used_model = generate_with_fallback(prompt)
        return jsonify({"reply": response.text, "model": used_model})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/<path:path>')
def static_files(path):
    return send_from_directory('.', path)

if __name__ == '__main__':
    # Cloud platforms set the PORT environment variable
    port = int(os.environ.get("PORT", 5050))
    app.run(host="0.0.0.0", port=port, debug=False)
