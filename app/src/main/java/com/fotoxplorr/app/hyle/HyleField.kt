package com.fotoxplorr.app.hyle

import androidx.compose.foundation.layout.size
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error as semanticsError
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.VisualTransformation
import com.asystemofcells.hyle.cells.HyleField

/**
 * The app's text field is Hyle's field (`com.asystemofcells.hyle.cells.HyleField`, the final
 * `fields.html` design, owner 2026-12-06). This wrapper only keeps the call shape the app's screens
 * already use: [errorText]/[error], [clearable], [monospace], [fieldTag] and a TalkBack name.
 *
 * The earlier local chrome (the rounded light card with a focus wedge) is gone. A single long line
 * no longer ends in an ellipsis while unfocused; it scrolls like any text field.
 */
@Composable
fun HyleTextField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    enabled: Boolean = true,
    error: Boolean = false,
    mandatory: Boolean = false,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    label: String? = null,
    errorText: String? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    singleLine: Boolean = true,
    @Suppress("UNUSED_PARAMETER") minLines: Int = 1,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    clearable: Boolean = false,
    monospace: Boolean = false,
    contentDescription: String? = null,
    /** A test tag for the editable node itself (the tag on [modifier] lands on the wrapping column). */
    fieldTag: String? = null,
) {
    val own = remember { FocusRequester() }
    val invalid = error || errorText != null
    val name = contentDescription ?: label ?: placeholder.takeIf { it.isNotEmpty() }
    val tail: (@Composable () -> Unit)? = if ((clearable && enabled && value.isNotEmpty()) || trailing != null) {
        {
            if (clearable && enabled && value.isNotEmpty()) {
                IconButton(
                    onClick = {
                        onValueChange("")
                        runCatching { own.requestFocus() } // clearing is editing: keep the caret and keyboard
                    },
                    modifier = Modifier.size(HYLE_FIELD_MIN_TARGET.dp),
                ) {
                    Icon(Icons.Outlined.Close, contentDescription = "Clear" + (label?.let { " $it" } ?: ""))
                }
            }
            trailing?.invoke()
        }
    } else null
    HyleField(
        value = value,
        onValueChange = onValueChange,
        label = label.orEmpty(),
        modifier = modifier,
        mandatory = mandatory,
        enabled = enabled,
        error = errorText,
        isError = error,
        placeholder = placeholder.takeIf { it.isNotEmpty() },
        singleLine = singleLine,
        visualTransformation = visualTransformation,
        keyboardOptions = keyboardOptions,
        keyboardActions = keyboardActions,
        trailing = tail,
        fieldModifier = Modifier
            .focusRequester(own)
            .then(if (fieldTag != null) Modifier.testTag(fieldTag) else Modifier)
            .semantics {
                if (name != null) this.contentDescription = name
                if (invalid) semanticsError(errorText ?: "Invalid value")
            },
        fontFamily = if (monospace) FontFamily.Monospace else null,
    )
}

/** The smallest touch target the field's own controls (the clear button) take, in dp. */
const val HYLE_FIELD_MIN_TARGET = 48
