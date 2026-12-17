import fs from "fs";
import path from "path";

export type GlobalState = {
  // Provider Data
  providerToken: string;
  date: string;

  // User Data
  userToken: string;
};

const initialState: GlobalState = {
  providerToken: "",
  date: "",
  userToken: "",
};

const stateFilePath = path.join(process.cwd(), "test-results", "global-state.json");

export class GlobalStateManager {
  // Save State to File
  static saveState(state: GlobalState) {
    // Create Directory If Not Exists
    const dir = path.dirname(stateFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Workers sign in concurrently; renaming a finished file means no reader sees a partial one
    const tmpPath = `${stateFilePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2));
    fs.renameSync(tmpPath, stateFilePath);
  }

  // Load State from File
  static loadState(): GlobalState {
    if (!fs.existsSync(stateFilePath)) {
      return { ...initialState };
    }

    try {
      const data = fs.readFileSync(stateFilePath, "utf8");
      return JSON.parse(data);
    } catch (error) {
      console.error("Error loading global state:", error);
      return { ...initialState };
    }
  }

  static setState(state: Partial<GlobalState>) {
    const currentState = this.loadState();
    this.saveState({ ...currentState, ...state });
  }

  static getToken(type: "provider" | "user") {
    const state = this.loadState();
    return state[type + "Token"];
  }

  static getDate() {
    const state = this.loadState();
    return state.date;
  }
}
