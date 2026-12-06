package cn.zhengzhengstudio.lifediary.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object LifeDiaryDesignTokens {
    val Pine = Color(0xFF244D3C)
    val Moss = Color(0xFF51685B)
    val Paper = Color(0xFFF8F6F0)
    val Canvas = Color(0xFFECEBE2)
    val Ink = Color(0xFF17221C)
}

private val LightColors = lightColorScheme(
    primary = LifeDiaryDesignTokens.Pine,
    onPrimary = Color.White,
    secondary = LifeDiaryDesignTokens.Moss,
    tertiary = Color(0xFF5D7167),
    background = LifeDiaryDesignTokens.Paper,
    surface = Color(0xFFFFFDF8),
    surfaceVariant = LifeDiaryDesignTokens.Canvas,
    onBackground = LifeDiaryDesignTokens.Ink,
    onSurface = LifeDiaryDesignTokens.Ink,
    onSurfaceVariant = Color(0xFF526057),
    outline = Color(0xFF788479),
    outlineVariant = Color(0xFFD9DFD5),
    primaryContainer = Color(0xFFDEE9DF),
    onPrimaryContainer = Color(0xFF234634)
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFFA7D3B5),
    onPrimary = Color(0xFF112D20),
    primaryContainer = Color(0xFF2D4E3B),
    onPrimaryContainer = Color(0xFFCCE9D4),
    secondary = Color(0xFFFFB4A6),
    background = Color(0xFF111713),
    surface = Color(0xFF18201B),
    surfaceVariant = Color(0xFF29342D),
    outlineVariant = Color(0xFF46574A)
)

private val LifeTypography = Typography(
    headlineMedium = TextStyle(fontSize = 28.sp, lineHeight = 36.sp, fontWeight = FontWeight.SemiBold),
    titleLarge = TextStyle(fontSize = 23.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 17.sp, lineHeight = 25.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 25.sp),
    bodyMedium = TextStyle(fontSize = 15.sp, lineHeight = 23.sp),
    bodySmall = TextStyle(fontSize = 13.sp, lineHeight = 20.sp),
    labelLarge = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 15.sp, fontWeight = FontWeight.Medium)
)

private val LifeShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(20.dp)
)

@Composable
fun LifeTheme(content: @Composable () -> Unit) {
    val colors = if (isSystemInDarkTheme()) DarkColors else LightColors
    MaterialTheme(
        colorScheme = colors,
        typography = LifeTypography,
        shapes = LifeShapes
    ) {
        CompositionLocalProvider(LocalContentColor provides colors.onBackground, content = content)
    }
}
