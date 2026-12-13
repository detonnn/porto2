import { reactive } from "vue";
export const MUSIC_TRACKS = [
  {
    title: "Alonica",
    artist: "LANY",
    src: "/frontend/assets/audio/alonica.mp3",
    duration: "3:57",
    cover: "/frontend/assets/img/alonica.jpg",
  },
  {
    title: "A Sorrowful Reunion",
    artist: "Reality Club",
    src: "/frontend/assets/audio/eyes.mp3",
    duration: "4:19",
    cover: "/frontend/assets/img/list2.jpeg",
  },
  {
    title: "It's You",
    artist: "Ali Gatie",
    src: "/frontend/assets/audio/itsyou.mp3",
    duration: "3:34",
    cover: "/frontend/assets/img/itsyou.jpg",
  },
  {
    title: "Sugar and Cinnamon",
    artist: "LANY",
    src: "/frontend/assets/audio/snc.mp3",
    duration: "3:36",
    cover: "/frontend/assets/img/snc.jpg",
  },
  {
    title: "White Ferrari",
    artist: "Frank Ocean",
    src: "/frontend/assets/audio/whiteferrari.mp3",
    duration: "4:09",
    cover: "/frontend/assets/img/whiteferrari.jpg",
  },
];

export const musicState = reactive({
  isPlaying: false,
  currentIndex: -1,
  currentTrack: null,
  assistantOpen: false,
  playerOpen: false,
  currentTime: 0,
  duration: 0,
});

let audioEl = null;
let endedListeners = [];

export function onTrackEnded(cb) {
  endedListeners.push(cb);
  return () => {
    endedListeners = endedListeners.filter((f) => f !== cb);
  };
}

function handleEnded() {
  musicState.isPlaying = false;
  const finished = musicState.currentTrack;
  endedListeners.forEach((cb) => {
    try {
      cb(finished);
    } catch {
    }
  });
}

function getAudio() {
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.addEventListener("ended", handleEnded);
    audioEl.addEventListener("pause", () => {
      if (!audioEl.ended) musicState.isPlaying = false;
    });
    audioEl.addEventListener("play", () => {
      musicState.isPlaying = true;
    });
    audioEl.addEventListener("timeupdate", () => {
      musicState.currentTime = audioEl.currentTime || 0;
      musicState.duration = audioEl.duration || 0;
    });
    audioEl.addEventListener("loadedmetadata", () => {
      musicState.duration = audioEl.duration || 0;
    });
    audioEl.addEventListener("durationchange", () => {
      musicState.duration = audioEl.duration || 0;
    });
    window.__dmpAudio = audioEl;
  }
  return audioEl;
}

export function hasTracks() {
  return MUSIC_TRACKS.length > 0;
}

export function playTrack(index = 0) {
  if (!hasTracks()) return false;
  const total = MUSIC_TRACKS.length;
  const i = ((index % total) + total) % total;
  const track = MUSIC_TRACKS[i];
  const audio = getAudio();
  musicState.currentIndex = i;
  musicState.currentTrack = track;
  musicState.currentTime = 0;
  musicState.duration = 0;
  audio.src = track.src;
  audio.play().catch(() => {
    musicState.isPlaying = false;
  });
  return true;
}

export function playNext() {
  if (!hasTracks()) return;
  playTrack(musicState.currentIndex + 1);
}

export function playPrev() {
  if (!hasTracks()) return;
  playTrack(musicState.currentIndex - 1);
}

export function pauseMusic() {
  if (audioEl) audioEl.pause();
  musicState.isPlaying = false;
}

export function stopMusic() {
  if (audioEl) {
    audioEl.pause();
    audioEl.currentTime = 0;
  }
  musicState.isPlaying = false;
  musicState.currentTrack = null;
  musicState.currentIndex = -1;
  musicState.currentTime = 0;
  musicState.duration = 0;
}

export function toggleMusic() {
  if (!hasTracks()) return "no-tracks";
  const audio = getAudio();
  if (!musicState.currentTrack) {
    playTrack(0);
    return "playing";
  }
  if (musicState.isPlaying) {
    audio.pause();
    return "paused";
  }
  audio.play().catch(() => {
    musicState.isPlaying = false;
  });
  return "playing";
}
