import { Jimp, ResizeStrategy } from "jimp";
import {
  type ImagePrepareForModelRequest,
  type ImagePrepareForModelResult,
  type ImageProcessorPort,
  type ImageResizeRequest,
  type ImageResizeResult,
} from "@zcode/contracts";
import { prepareJimpImageForModel } from "./jimp-compression.js";
import { detectImageMediaType, jimpOutputMediaType, throwIfAborted } from "./jimp-media.js";

export function createJimpImageProcessorAdapter(): ImageProcessorPort {
  return new JimpImageProcessorAdapter();
}

class JimpImageProcessorAdapter implements ImageProcessorPort {
  async resizeToFit(
    request: ImageResizeRequest,
    options: { signal?: AbortSignal } = {},
  ): Promise<ImageResizeResult> {
    throwIfAborted(options.signal);
    if (!Number.isFinite(request.maxDimension) || request.maxDimension <= 0) {
      throw new Error("Image resize maxDimension must be a positive finite number");
    }

    const input = Buffer.from(request.data);
    // webp 直通只看真实字节，不信声明类型（声明 webp 的 BMP 也会被拒）。
    if (detectImageMediaType(input) === "image/webp") {
      return {
        data: input,
        mediaType: request.mediaType,
        resized: false,
      };
    }

    const image = await Jimp.read(input);
    throwIfAborted(options.signal);

    const originalWidth = image.bitmap.width;
    const originalHeight = image.bitmap.height;
    // 只有字节本身是模型可接受格式时才原样返回，并以识别出的真实类型标注；
    // BMP/TIFF 等可解码格式即使尺寸合规也要重新编码（见 jimp-media.ts 的修复说明）。
    const sniffed = detectImageMediaType(input);
    if (sniffed && originalWidth <= request.maxDimension && originalHeight <= request.maxDimension) {
      return {
        data: input,
        mediaType: sniffed,
        originalWidth,
        originalHeight,
        width: originalWidth,
        height: originalHeight,
        resized: false,
      };
    }

    const needsResize = originalWidth > request.maxDimension || originalHeight > request.maxDimension;
    if (needsResize) {
      image.scaleToFit({
        h: request.maxDimension,
        mode: ResizeStrategy.BICUBIC,
        w: request.maxDimension,
      });
    }
    throwIfAborted(options.signal);

    const outputMediaType = jimpOutputMediaType(request.mediaType, image.mime);
    const data = await image.getBuffer(outputMediaType);
    throwIfAborted(options.signal);

    return {
      data,
      mediaType: outputMediaType,
      originalWidth,
      originalHeight,
      width: image.bitmap.width,
      height: image.bitmap.height,
      resized: needsResize,
    };
  }

  prepareForModel(
    request: ImagePrepareForModelRequest,
    options: { signal?: AbortSignal } = {},
  ): Promise<ImagePrepareForModelResult> {
    return prepareJimpImageForModel(request, options);
  }
}
