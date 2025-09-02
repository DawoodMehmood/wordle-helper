# Wordle Helper (Chrome Extension)

A handy in-page assistant for [Wordle](https://www.nytimes.com/games/wordle) that suggests valid guesses and helps you solve the puzzle faster.  
It adds a **floating button ("W")** to your Wordle tab, opening a persistent panel with suggestions.

---

## ✨ Features

- 🟦 **In-page floating panel** — no popup hassle, always available inside the Wordle tab.
- 🎲 **Random 10 words** — before your first attempt, get 10 random valid ideas to kick things off.
- 📋 **Read & Suggest** — after each attempt, automatically generates a full list of matching words based on Wordle’s feedback (green/yellow/gray).
- ⌨️ **Enter button** — submit your typed word directly from the panel.
- ▶️ **Fill button** — click next to any suggestion to auto-type it into the game (does not auto-submit).
- 🔄 **Auto-refresh** — suggestions update automatically after each attempt, plus a fallback refresh 3s after clicking Enter.

---

## 🚀 Setup

### 1. Clone the repository
```bash
git clone https://github.com/DawoodMehmood/wordle-helper.git
cd wordle-helper
```

### 2. Load into Chrome

1. Open Chrome and go to `Extensions > Manage Extensions` or enter `chrome://extensions/` in the search bar.
2. Toggle **Developer mode** (top right).
3. Click **Load unpacked**.
4. Select the project folder (`wordle-helper`).

### 3. Play Wordle 🎉

* Open [Wordle](https://www.nytimes.com/games/wordle).
* A floating **“W”** button will appear near the top-right automatically.
* Click it to open the panel with **Random 10**, **Read & Suggest**, and **Enter**.
