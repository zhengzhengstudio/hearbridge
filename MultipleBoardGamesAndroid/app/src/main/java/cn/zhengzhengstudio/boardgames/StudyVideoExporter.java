/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import android.content.ContentValues;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.media.MediaCodec;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.Surface;
import cn.zhengzhengstudio.boardgames.BoardAnalysis;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.List;

final class StudyVideoExporter {
    private static final int WIDTH = 960;
    private static final int HEIGHT = 720;
    private static final String MIME = "video/avc";

    private StudyVideoExporter() {
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    static String export(Context context, List<BoardAnalysis.Position> frames, List<Integer> scores) throws Exception {
        FileInputStream input;
        if (frames.isEmpty()) {
            throw new IllegalArgumentException("\u5f53\u524d\u8fd8\u6ca1\u6709\u53ef\u5bfc\u51fa\u7684\u68cb\u5c40\u3002");
        }
        File temp = File.createTempFile("board-study-", ".mp4", context.getCacheDir());
        MediaCodec encoder = null;
        MediaMuxer muxer = null;
        Surface surface = null;
        boolean muxerStarted = false;
        int track = -1;
        try {
            MediaFormat format = MediaFormat.createVideoFormat((String)MIME, (int)960, (int)720);
            format.setInteger("color-format", 2130708361);
            format.setInteger("bitrate", 2000000);
            format.setInteger("frame-rate", 10);
            format.setInteger("i-frame-interval", 1);
            encoder = MediaCodec.createEncoderByType((String)MIME);
            encoder.configure(format, null, null, 1);
            surface = encoder.createInputSurface();
            muxer = new MediaMuxer(temp.getAbsolutePath(), 0);
            encoder.start();
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            int count = Math.max(frames.size(), 4);
            for (int index = 0; index < count; ++index) {
                int frameIndex = Math.min(index, frames.size() - 1);
                Canvas canvas = surface.lockHardwareCanvas();
                try {
                    StudyVideoExporter.render(canvas, frames.get(frameIndex), scores, frameIndex, frames.size());
                }
                finally {
                    surface.unlockCanvasAndPost(canvas);
                }
                Thread.sleep(300L);
                int[] output = StudyVideoExporter.drain(encoder, muxer, info, track, muxerStarted, false);
                track = output[0];
                muxerStarted = output[1] == 1;
            }
            encoder.signalEndOfInputStream();
            int[] output = StudyVideoExporter.drain(encoder, muxer, info, track, muxerStarted, true);
            muxerStarted = output[1] == 1;
        }
        finally {
            if (surface != null) {
                surface.release();
            }
            if (encoder != null) {
                try {
                    encoder.stop();
                }
                catch (Exception format) {}
                encoder.release();
            }
            if (muxer != null) {
                if (muxerStarted) {
                    muxer.stop();
                }
                muxer.release();
            }
        }
        if (temp.length() < 1024L) {
            throw new IllegalStateException("\u89c6\u9891\u7f16\u7801\u5668\u6ca1\u6709\u4ea7\u751f\u6709\u6548\u753b\u9762\u3002");
        }
        String name = "\u94ee\u94ee\u684c\u6e38-\u7814\u4e60-" + System.currentTimeMillis() + ".mp4";
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues values = new ContentValues();
            values.put("_display_name", name);
            values.put("mime_type", "video/mp4");
            values.put("relative_path", Environment.DIRECTORY_MOVIES + "/\u94ee\u94ee\u684c\u6e38");
            Uri destination = context.getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
            if (destination == null) {
                throw new IllegalStateException("\u65e0\u6cd5\u521b\u5efa\u89c6\u9891\u6587\u4ef6\u3002");
            }
            try {
                input = new FileInputStream(temp);
                try (OutputStream output = context.getContentResolver().openOutputStream(destination);){
                    if (output == null) {
                        throw new IllegalStateException("\u65e0\u6cd5\u5199\u5165\u89c6\u9891\u6587\u4ef6\u3002");
                    }
                    StudyVideoExporter.copy(input, output);
                }
                finally {
                    input.close();
                }
            }
            catch (Exception error) {
                context.getContentResolver().delete(destination, null, null);
                throw error;
            }
            finally {
                temp.delete();
            }
            return "\u5df2\u4fdd\u5b58\u5230\u300c\u5f71\u7247 / \u94ee\u94ee\u684c\u6e38 / " + name + "\u300d\uff0c\u53ef\u5728\u6587\u4ef6\u6216\u76f8\u518c\u4e2d\u67e5\u770b\u3002";
        }
        File folder = context.getExternalFilesDir(Environment.DIRECTORY_MOVIES);
        if (folder == null) {
            throw new IllegalStateException("\u8bbe\u5907\u6ca1\u6709\u53ef\u7528\u7684\u89c6\u9891\u76ee\u5f55\u3002");
        }
        File destination = new File(folder, name);
        try {
            input = new FileInputStream(temp);
            try (FileOutputStream output = new FileOutputStream(destination);){
                StudyVideoExporter.copy(input, output);
            }
            finally {
                input.close();
            }
        }
        finally {
            temp.delete();
        }
        return "\u5df2\u4fdd\u5b58\u5230 " + destination.getAbsolutePath();
    }

    private static void copy(FileInputStream input, OutputStream output) throws Exception {
        int count;
        byte[] buffer = new byte[65536];
        while ((count = input.read(buffer)) >= 0) {
            output.write(buffer, 0, count);
        }
    }

    private static int[] drain(MediaCodec encoder, MediaMuxer muxer, MediaCodec.BufferInfo info, int track, boolean started, boolean end) {
        for (int attempts = 0; attempts < (end ? 500 : 30); ++attempts) {
            int index = encoder.dequeueOutputBuffer(info, end ? 10000L : 0L);
            if (index == -1) {
                if (end) continue;
                break;
            }
            if (index == -2) {
                if (started) {
                    throw new IllegalStateException("\u89c6\u9891\u683c\u5f0f\u91cd\u590d\u53d8\u5316\u3002");
                }
                track = muxer.addTrack(encoder.getOutputFormat());
                muxer.start();
                started = true;
                continue;
            }
            if (index < 0) continue;
            ByteBuffer data = encoder.getOutputBuffer(index);
            if (data != null && info.size > 0 && started) {
                data.position(info.offset);
                data.limit(info.offset + info.size);
                muxer.writeSampleData(track, data, info);
            }
            boolean finished = (info.flags & 4) != 0;
            encoder.releaseOutputBuffer(index, false);
            if (finished) break;
        }
        return new int[]{track, started ? 1 : 0};
    }

    private static void render(Canvas canvas, BoardAnalysis.Position state, List<Integer> scores, int index, int total) {
        Paint paint = new Paint(1);
        canvas.drawColor(Color.rgb((int)16, (int)35, (int)31));
        paint.setColor(Color.rgb((int)248, (int)231, (int)189));
        paint.setTextSize(30.0f);
        paint.setFakeBoldText(true);
        canvas.drawText(StudyVideoExporter.gameName(state.game) + " \u00b7 \u68cb\u5c40\u7814\u4e60", 36.0f, 42.0f, paint);
        int columns = "xiangqi".equals(state.game) ? 9 : state.size;
        int rows = "xiangqi".equals(state.game) ? 10 : state.size;
        float left = 70.0f;
        float top = 110.0f;
        float boardWidth = 508.0f;
        float boardHeight = 508.0f;
        paint.setColor(Color.rgb((int)242, (int)217, (int)160));
        canvas.drawRoundRect(24.0f, 60.0f, 624.0f, 660.0f, 8.0f, 8.0f, paint);
        paint.setColor(Color.rgb((int)101, (int)78, (int)46));
        paint.setStrokeWidth(2.0f);
        for (int col = 0; col < columns; ++col) {
            float x = left + (float)col * boardWidth / ((float)columns - 1.0f);
            canvas.drawLine(x, top, x, top + boardHeight, paint);
        }
        for (int row = 0; row < rows; ++row) {
            float y = top + (float)row * boardHeight / ((float)rows - 1.0f);
            canvas.drawLine(left, y, left + boardWidth, y, paint);
        }
        for (int point = 0; point < state.board.length; ++point) {
            String piece = state.board[point];
            if (piece == null || piece.isEmpty()) continue;
            float x = left + (float)(point % columns) * boardWidth / ((float)columns - 1.0f);
            float y = top + (float)(point / columns) * boardHeight / ((float)rows - 1.0f);
            float radius = "xiangqi".equals(state.game) ? 22.0f : Math.min(16.0f, 240.0f / (float)columns);
            paint.setColor("xiangqi".equals(state.game) || "2".equals(piece) ? Color.rgb((int)249, (int)245, (int)229) : Color.rgb((int)20, (int)29, (int)29));
            canvas.drawCircle(x, y, radius, paint);
            if (!"xiangqi".equals(state.game)) continue;
            paint.setColor(piece.startsWith("r") ? Color.rgb((int)164, (int)53, (int)43) : Color.rgb((int)38, (int)54, (int)48));
            paint.setTextSize(25.0f);
            paint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText(StudyVideoExporter.pieceLabel(piece), x, y + 9.0f, paint);
            paint.setTextAlign(Paint.Align.LEFT);
        }
        paint.setColor(Color.rgb((int)248, (int)231, (int)189));
        paint.setTextSize(21.0f);
        canvas.drawText("\u7b2c " + (index + 1) + " / " + total + " \u4e2a\u5c40\u9762", 650.0f, 115.0f, paint);
        canvas.drawText("\u8f6e\u5230" + (state.currentPlayer == 1 ? "\u5148\u624b" : "\u540e\u624b"), 650.0f, 155.0f, paint);
        canvas.drawText("\u5c40\u52bf\u8d70\u52bf", 650.0f, 230.0f, paint);
        paint.setColor(Color.rgb((int)25, (int)53, (int)43));
        canvas.drawRoundRect(645.0f, 250.0f, 930.0f, 400.0f, 9.0f, 9.0f, paint);
        int scale = 10;
        for (int point = 0; point <= index && point < scores.size(); ++point) {
            scale = Math.max(scale, Math.abs(scores.get(point)));
        }
        paint.setColor(Color.rgb((int)225, (int)186, (int)103));
        paint.setStrokeWidth(4.0f);
        paint.setStyle(Paint.Style.STROKE);
        Path curve = new Path();
        for (int point = 0; point <= index && point < scores.size(); ++point) {
            float x = 660.0f + (float)point * 255.0f / (float)Math.max(1, total - 1);
            float y = 325.0f - (float)scores.get(point).intValue() / (float)scale * 55.0f;
            if (point == 0) {
                curve.moveTo(x, y);
                continue;
            }
            curve.lineTo(x, y);
        }
        canvas.drawPath(curve, paint);
        paint.setStyle(Paint.Style.FILL);
        if (index < scores.size()) {
            float markerX = 660.0f + (float)index * 255.0f / (float)Math.max(1, total - 1);
            float markerY = 325.0f - (float)scores.get(index).intValue() / (float)scale * 55.0f;
            canvas.drawCircle(markerX, markerY, 6.0f, paint);
        }
    }

    private static String gameName(String game) {
        if ("go".equals(game)) {
            return "\u56f4\u68cb";
        }
        if ("xiangqi".equals(game)) {
            return "\u4e2d\u56fd\u8c61\u68cb";
        }
        return "\u4e94\u5b50\u68cb";
    }

    private static String pieceLabel(String piece) {
        if (piece.length() < 2) {
            return "";
        }
        switch (piece.charAt(1)) {
            case 'K': {
                return piece.charAt(0) == 'r' ? "\u5e05" : "\u5c06";
            }
            case 'A': {
                return piece.charAt(0) == 'r' ? "\u4ed5" : "\u58eb";
            }
            case 'B': {
                return piece.charAt(0) == 'r' ? "\u76f8" : "\u8c61";
            }
            case 'N': {
                return "\u9a6c";
            }
            case 'R': {
                return "\u8f66";
            }
            case 'C': {
                return "\u70ae";
            }
            case 'P': {
                return piece.charAt(0) == 'r' ? "\u5175" : "\u5352";
            }
        }
        return "";
    }
}
