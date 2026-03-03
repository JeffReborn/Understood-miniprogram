Page({
  data: {
    analysis: null,
    raw_text: null,
    themeColor: "#4CAF50",
    themeDark: "#388E3C",
    themeLight: "rgba(76,175,80,0.12)",
    scoreWidths: {
      tone_intensity: "60%",
      warmth: "40%",
      distance: "60%",
      pressure: "40%",
    },
    scenarioMatchLow: false,
    selectedScenarioZh: "职场",
    inferredScenarioZh: "职场",
  },

  goReanalyze() {
    wx.reLaunch({ url: '/pages/home/home' });
  },

  onLoad() {
    const eventChannel = this.getOpenerEventChannel();
    eventChannel.on("analysisData", (data) => {
      const update = {};

      if (data.analysis) {
        update.analysis = data.analysis;
        const ss = data.analysis.signal_scores || {};
        update.scoreWidths = {
          tone_intensity: (ss.tone_intensity || 1) * 20 + "%",
          warmth: (ss.warmth || 1) * 20 + "%",
          distance: (ss.distance || 1) * 20 + "%",
          pressure: (ss.pressure || 1) * 20 + "%",
        };
        const sm = data.analysis.scenario_match;
        if (sm) {
          update.scenarioMatchLow = sm.match_score < 50;
          update.selectedScenarioZh = this._scenarioToZh(sm.selected);
          update.inferredScenarioZh = this._scenarioToZh(sm.inferred);
        } else {
          update.scenarioMatchLow = false;
          update.selectedScenarioZh = "职场";
          update.inferredScenarioZh = "职场";
        }
      }

      if (data.raw_text) update.raw_text = data.raw_text;

      if (data.theme) {
        update.themeColor = data.theme.color;
        update.themeDark = data.theme.dark;
        update.themeLight = data.theme.light;
      }

      this.setData(update);
    });
  },

  _scenarioToZh(val) {
    if (!val || typeof val !== "string") return "职场";
    const v = val.trim().toLowerCase();
    if (v === "social") return "社交";
    if (v === "relationship") return "情感";
    return "职场";
  },
});
