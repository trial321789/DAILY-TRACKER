package com.lifeos.tracker;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;

/**
 * Static stick man for the gentle popup: drinking from a water bottle
 * (water) or stretching (break). Plain Canvas drawing, no assets.
 */
public class StickManView extends View {

    public static final int MODE_DRINK = 0;
    public static final int MODE_REST = 1;

    private final Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint waterFill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private int mode = MODE_DRINK;

    public StickManView(Context context) {
        super(context);

        float density = getResources().getDisplayMetrics().density;
        stroke.setColor(Color.parseColor("#f1f5f9"));
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(4 * density);
        stroke.setStrokeCap(Paint.Cap.ROUND);

        fill.setColor(Color.parseColor("#60a5fa"));
        fill.setStyle(Paint.Style.FILL);

        waterFill.setColor(Color.parseColor("#93c5fd"));
        waterFill.setStyle(Paint.Style.FILL);
    }

    public void setMode(int mode) {
        this.mode = mode;
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);

        float width = getWidth();
        float height = getHeight();
        float cx = width * 0.42f;
        float radius = Math.min(width, height) * 0.09f;
        float headY = height * 0.16f;
        float bodyEnd = height * 0.58f;

        canvas.drawCircle(cx, headY, radius, stroke);
        canvas.drawLine(cx, headY + radius, cx, bodyEnd, stroke);
        canvas.drawLine(cx, bodyEnd, cx - width * 0.08f, height * 0.84f, stroke);
        canvas.drawLine(cx, bodyEnd, cx + width * 0.08f, height * 0.84f, stroke);

        if (mode == MODE_DRINK) {
            float handX = cx + width * 0.13f;
            float handY = headY + radius;
            canvas.drawLine(cx, height * 0.36f, handX, handY + height * 0.06f, stroke);

            RectF bottle = new RectF(
                    handX - width * 0.035f,
                    handY - height * 0.18f,
                    handX + width * 0.035f,
                    handY + height * 0.06f);
            canvas.drawRoundRect(bottle, 10, 10, fill);
            canvas.drawRect(
                    handX - width * 0.013f,
                    bottle.top - height * 0.035f,
                    handX + width * 0.013f,
                    bottle.top,
                    fill);

            RectF water = new RectF(
                    bottle.left + 4,
                    bottle.top + bottle.height() * 0.5f,
                    bottle.right - 4,
                    bottle.bottom - 4);
            canvas.drawRoundRect(water, 8, 8, waterFill);
        } else {
            canvas.drawLine(cx, height * 0.36f, cx - width * 0.16f, height * 0.20f, stroke);
            canvas.drawLine(cx, height * 0.36f, cx + width * 0.16f, height * 0.20f, stroke);
        }
    }
}
