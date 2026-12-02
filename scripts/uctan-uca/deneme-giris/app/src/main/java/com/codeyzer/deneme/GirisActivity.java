package com.codeyzer.deneme;

import android.app.Activity;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;

/**
 * Otomatik doldurmayı denemek için yerel giriş ekranı: alanlar otomatik doldurma ipuçlarını taşır, "Giriş" etkinliği
 * kapatır ve sistem kaydetmeyi önerir. Deneme uygulamasıdır, mağazaya girmez.
 */
public class GirisActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setFitsSystemWindows(true);
        layout.setPadding(48, 400, 48, 48);
        EditText user = new EditText(this);
        user.setHint("Kullanıcı adı");
        user.setId(View.generateViewId());
        user.setAutofillHints(View.AUTOFILL_HINT_USERNAME);
        user.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        EditText password = new EditText(this);
        password.setHint("Parola");
        password.setId(View.generateViewId());
        password.setAutofillHints(View.AUTOFILL_HINT_PASSWORD);
        password.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        Button login = new Button(this);
        login.setText("Giriş");
        login.setOnClickListener(v -> finish());
        layout.addView(user);
        layout.addView(password);
        layout.addView(login);
        setContentView(layout);
    }
}
