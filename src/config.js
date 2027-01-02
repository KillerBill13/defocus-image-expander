// 设置区。宽和高只提供比例，例如 2560 × 1440 和 1920 × 1080 完全等效。
const REFERENCE_WIDTH  = 1920;
const REFERENCE_HEIGHT = 1080;
const BLUR_RADIUS      = 0.060; // 圆形光圈半径 ÷ 输出短边
const SOFTNESS         = 0.22;  // 光圈柔化高斯 σ ÷ 光圈半径
const EXACT_RATIO      = true;  // false 时允许按像素取整
const ORIGINAL_PERCENT = 100; // 调低占比只扩大画布，原图始终原尺寸
const OUTPUT_16BIT     = false; // true 使 8 位输入也输出 16 位，全范围 ×257，窄范围颜色 ×256，Alpha 一律 ×257

const MEMORY_MIB = 1024; // 支持 256 / 512 / 1024 / 2048 / 4096
const TAG_SRGB = false;  // 给未标记的普通 PNG 写入 sRGB
const DITHER = false;    // 仅对新生成的 8 位背景进行有序抖动
