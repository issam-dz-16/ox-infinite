import os
import google.generativeai as genai
from dotenv import load_dotenv

load_dotenv()
API_KEY = os.environ.get("GOOGLE_GENERATIVE_AI_API_KEY")
genai.configure(api_key=API_KEY)

print("Listing supported models details:")
for m in genai.list_models():
  if 'generateContent' in m.supported_generation_methods:
    print(f"Name: {m.name}, Display: {m.display_name}")
