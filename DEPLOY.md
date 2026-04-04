# 🚀 How to Deploy OX Infinite to the Web

Follow these steps to make OX Infinite reachable for everyone via a unique URL.

## Step 1: Push your code to GitHub
1. Create a new repository on [GitHub](https://github.com).
2. Open your terminal in this project folder and run:
   ```bash
   git init
   git add .
   git commit -m "Deploying OX Infinite"
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
   git push -u origin main
   ```

## Step 2: Choose a Hosting Provider

### Option A: Render (Recommended)
1. Go to [Render.com](https://render.com) and create a free account.
2. Click **New +** and select **Web Service**.
3. Connect your GitHub repository.
4. Render will automatically detect the `Procfile`.
5. **Critical:** Go to the **Environment** tab and add this variable:
   - `GOOGLE_GENERATIVE_AI_API_KEY` = `(Your Gemini API Key)`
6. Click **Deploy**.

### Option B: Railway
1. Go to [Railway.app](https://railway.app).
2. Click **New Project** -> **Deploy from GitHub repo**.
3. Go to **Variables** and add:
   - `GOOGLE_GENERATIVE_AI_API_KEY` = `(Your Gemini API Key)`
4. Railway will use the `Procfile` and start your app.

## Step 3: Success!
Once the deployment is finished, you will get a link like `https://ox-infinite.onrender.com`. Share it with your friends! ✦
