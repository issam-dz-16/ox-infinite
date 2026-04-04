import os
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import google.generativeai as genai
from dotenv import load_dotenv
import PIL.Image
import io

# Load environment variables
load_dotenv()

app = Flask(__name__, static_folder='.')
CORS(app)

# Configure Gemini API
API_KEY = os.environ.get("GOOGLE_GENERATIVE_AI_API_KEY")
if API_KEY:
    genai.configure(api_key=API_KEY)
else:
    print("Warning: GOOGLE_GENERATIVE_AI_API_KEY not found in environment variables.")

model = genai.GenerativeModel('gemini-3-flash-preview')

@app.route('/')
def index():
    return send_from_directory('.', 'index.html')

@app.route('/<path:path>')
def static_files(path):
    return send_from_directory('.', path)

@app.route('/api/chat', methods=['POST'])
def chat():
    # Check if it's a multipart form (for images/files)
    if request.content_type.startswith('multipart/form-data'):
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
            if not API_KEY:
                return jsonify({"reply": "API Key missing. Please set GOOGLE_GENERATIVE_AI_API_KEY."})
                
            response = model.generate_content(prompt_parts)
            return jsonify({"reply": response.text})
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # Fallback to JSON for normal chat
    data = request.json
    message = data.get('message')
    context = data.get('context', '')
    
    if not message:
        return jsonify({"error": "No message provided"}), 400
    
    prompt = f"Context: {context}\n\nUser: {message}\n\nAssistant:"
    
    try:
        if not API_KEY:
             return jsonify({"reply": "API Key missing. Please set GOOGLE_GENERATIVE_AI_API_KEY."})
             
        response = model.generate_content(prompt)
        return jsonify({"reply": response.text})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    # Cloud platforms set the PORT environment variable
    port = int(os.environ.get("PORT", 5050))
    app.run(host="0.0.0.0", port=port, debug=False)
